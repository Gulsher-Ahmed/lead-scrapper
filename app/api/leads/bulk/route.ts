import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { leads, activities } from '@/lib/db/schema'
import { eq, and, inArray } from 'drizzle-orm'

// TODO: Replace with real auth when wired up
const USER_ID = 'local-user'

type BulkOperation =
  | { action: 'stage'; ids: number[]; stage: string }
  | { action: 'tag'; ids: number[]; tags: string[]; mode: 'add' | 'set' }
  | { action: 'delete'; ids: number[] }
  | { action: 'export'; ids: number[] }

/**
 * POST /api/leads/bulk
 * Bulk operations: stage change, tag, delete, export.
 * Body: { action: 'stage'|'tag'|'delete'|'export', ids: number[], ...params }
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as BulkOperation

    if (!body.ids || !Array.isArray(body.ids) || body.ids.length === 0) {
      return NextResponse.json(
        { error: 'A non-empty ids array is required' },
        { status: 400 }
      )
    }

    switch (body.action) {
      case 'stage': {
        if (!body.stage) {
          return NextResponse.json(
            { error: 'stage field is required for stage action' },
            { status: 400 }
          )
        }

        // Fetch existing leads to record stage changes
        const existingLeads = await db
          .select({ id: leads.id, stage: leads.stage, name: leads.name })
          .from(leads)
          .where(and(eq(leads.userId, USER_ID), inArray(leads.id, body.ids)))

        // Update all matching leads
        await db
          .update(leads)
          .set({ stage: body.stage, updatedAt: new Date() })
          .where(and(eq(leads.userId, USER_ID), inArray(leads.id, body.ids)))

        // Create activities for each stage change
        const activityValues = existingLeads
          .filter((l) => l.stage !== body.stage)
          .map((l) => ({
            userId: USER_ID,
            leadId: l.id,
            type: 'stage_changed' as const,
            message: `Stage changed from ${l.stage} to ${body.stage}`,
          }))

        if (activityValues.length > 0) {
          await db.insert(activities).values(activityValues)
        }

        return NextResponse.json({
          success: true,
          updated: existingLeads.length,
        })
      }

      case 'tag': {
        if (!body.tags || !Array.isArray(body.tags)) {
          return NextResponse.json(
            { error: 'tags array is required for tag action' },
            { status: 400 }
          )
        }

        const existingLeads = await db
          .select({ id: leads.id, tags: leads.tags, name: leads.name })
          .from(leads)
          .where(and(eq(leads.userId, USER_ID), inArray(leads.id, body.ids)))

        for (const lead of existingLeads) {
          let newTags: string[]
          if (body.mode === 'set') {
            newTags = body.tags
          } else {
            // 'add' mode: merge without duplicates
            const existingTags = lead.tags || []
            newTags = [...new Set([...existingTags, ...body.tags])]
          }

          await db
            .update(leads)
            .set({ tags: newTags, updatedAt: new Date() })
            .where(and(eq(leads.id, lead.id), eq(leads.userId, USER_ID)))
        }

        // Create activities
        const activityValues = existingLeads.map((l) => ({
          userId: USER_ID,
          leadId: l.id,
          type: 'tagged' as const,
          message: `Tags bulk updated: [${body.tags.join(', ')}] (${body.mode || 'add'})`,
        }))

        if (activityValues.length > 0) {
          await db.insert(activities).values(activityValues)
        }

        return NextResponse.json({
          success: true,
          updated: existingLeads.length,
        })
      }

      case 'delete': {
        // Delete activities for these leads
        await db
          .delete(activities)
          .where(inArray(activities.leadId, body.ids))

        // Delete the leads
        const result = await db
          .delete(leads)
          .where(and(eq(leads.userId, USER_ID), inArray(leads.id, body.ids)))
          .returning({ id: leads.id })

        return NextResponse.json({
          success: true,
          deleted: result.length,
        })
      }

      case 'export': {
        // Fetch full lead data for export
        const exportLeads = await db
          .select()
          .from(leads)
          .where(and(eq(leads.userId, USER_ID), inArray(leads.id, body.ids)))

        // Return as CSV-ready JSON (frontend can convert to CSV/download)
        const exportData = exportLeads.map((l) => ({
          name: l.name,
          email: l.email,
          phone: l.phone,
          website: l.website,
          address: l.address,
          category: l.category,
          stage: l.stage,
          score: l.scoreOverride ?? l.score,
          tags: (l.tags || []).join('; '),
          socials: l.socials ? Object.entries(l.socials).map(([k, v]) => `${k}:${v}`).join('; ') : '',
          allEmails: (l.allEmails || []).join('; '),
          notes: l.notes || '',
        }))

        return NextResponse.json({
          success: true,
          count: exportData.length,
          data: exportData,
        })
      }

      default:
        return NextResponse.json(
          { error: 'Invalid action. Must be one of: stage, tag, delete, export' },
          { status: 400 }
        )
    }
  } catch (error) {
    console.error('POST /api/leads/bulk error:', error)
    return NextResponse.json({ error: 'Bulk operation failed' }, { status: 500 })
  }
}
