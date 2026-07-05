import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { leads, activities } from '@/lib/db/schema'
import { eq, and, ilike, inArray, desc } from 'drizzle-orm'
import { sql } from 'drizzle-orm'
import crypto from 'crypto'

// TODO: Replace with real auth when wired up
const USER_ID = 'local-user'

/** Compute auto-score based on lead data richness. */
function computeScore(lead: {
  email?: string | null
  website?: string | null
  phone?: string | null
  socials?: Record<string, string> | null
  scanStatus?: string | null
}): number {
  let score = 0
  if (lead.email) score += 20
  if (lead.website) score += 15
  if (lead.phone) score += 10
  if (lead.socials && Object.keys(lead.socials).length > 0) score += 5
  if (lead.scanStatus === 'found') score += 10
  if (lead.scanStatus === 'unreachable') score -= 5
  return score
}

/** Compute dedupe key: prefer email > website hostname > osmId > name+address hash. */
function computeDedupeKey(lead: {
  email?: string | null
  website?: string | null
  osmId?: string | null
  name: string
  address?: string | null
}): string {
  if (lead.email) {
    return lead.email.toLowerCase().trim()
  }
  if (lead.website) {
    try {
      const url = new URL(
        lead.website.startsWith('http') ? lead.website : `https://${lead.website}`
      )
      return url.hostname.toLowerCase()
    } catch {
      // fall through
    }
  }
  if (lead.osmId) {
    return `osm:${lead.osmId}`
  }
  const raw = `${lead.name}:${lead.address || ''}`
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16)
}

/**
 * GET /api/leads
 * List leads with optional filters: listId, stage, tag, search (name/address/email)
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const listId = searchParams.get('listId')
    const stage = searchParams.get('stage')
    const tag = searchParams.get('tag')
    const search = searchParams.get('search')

    const conditions = [eq(leads.userId, USER_ID)]

    if (listId) {
      conditions.push(eq(leads.listId, parseInt(listId, 10)))
    }
    if (stage) {
      conditions.push(eq(leads.stage, stage))
    }
    if (tag) {
      // Filter leads where tags JSON array contains the given tag
      conditions.push(sql`${leads.tags}::jsonb @> ${JSON.stringify([tag])}::jsonb`)
    }
    if (search) {
      const pattern = `%${search}%`
      conditions.push(
        sql`(${ilike(leads.name, pattern)} OR ${ilike(leads.address ?? sql`''`, pattern)} OR ${ilike(leads.email ?? sql`''`, pattern)})`
      )
    }

    const results = await db
      .select()
      .from(leads)
      .where(and(...conditions))
      .orderBy(desc(leads.createdAt))

    return NextResponse.json({ leads: results })
  } catch (error) {
    console.error('GET /api/leads error:', error)
    return NextResponse.json({ error: 'Failed to fetch leads' }, { status: 500 })
  }
}

/**
 * POST /api/leads
 * Save leads from agent results.
 * Body: { listId: number, leads: Array<{ name, category?, address?, ... }> }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { listId, leads: incomingLeads } = body as {
      listId: number
      leads: Array<{
        osmId?: string
        name: string
        category?: string
        address?: string
        lat?: string
        lon?: string
        website?: string
        phone?: string
        email?: string
        allEmails?: string[]
        socials?: Record<string, string>
        scanStatus?: string
        emailSource?: string
        tags?: string[]
        notes?: string
      }>
    }

    if (!listId || !Array.isArray(incomingLeads) || incomingLeads.length === 0) {
      return NextResponse.json(
        { error: 'listId and a non-empty leads array are required' },
        { status: 400 }
      )
    }

    const inserted = []

    for (const lead of incomingLeads) {
      const dedupeKey = computeDedupeKey(lead)
      const score = computeScore(lead)

      const [newLead] = await db
        .insert(leads)
        .values({
          userId: USER_ID,
          listId,
          dedupeKey,
          osmId: lead.osmId || null,
          name: lead.name,
          category: lead.category || null,
          address: lead.address || null,
          lat: lead.lat || null,
          lon: lead.lon || null,
          website: lead.website || null,
          phone: lead.phone || null,
          email: lead.email || null,
          allEmails: lead.allEmails || null,
          socials: lead.socials || null,
          scanStatus: lead.scanStatus || null,
          emailSource: lead.emailSource || null,
          stage: 'new',
          score,
          tags: lead.tags || [],
          notes: lead.notes || null,
        })
        .returning()

      // Create "created" activity
      await db.insert(activities).values({
        userId: USER_ID,
        leadId: newLead.id,
        type: 'created',
        message: `Lead "${newLead.name}" added to list`,
      })

      inserted.push(newLead)
    }

    return NextResponse.json({ inserted, count: inserted.length }, { status: 201 })
  } catch (error) {
    console.error('POST /api/leads error:', error)
    return NextResponse.json({ error: 'Failed to save leads' }, { status: 500 })
  }
}
