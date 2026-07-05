import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { leads, activities } from '@/lib/db/schema'
import { eq, and, desc } from 'drizzle-orm'

// TODO: Replace with real auth when wired up
const USER_ID = 'local-user'

type RouteParams = { params: Promise<{ id: string }> }

/**
 * GET /api/leads/[id]
 * Fetch a single lead with its activity history.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params
    const leadId = parseInt(id, 10)

    const [lead] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.id, leadId), eq(leads.userId, USER_ID)))

    if (!lead) {
      return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
    }

    const leadActivities = await db
      .select()
      .from(activities)
      .where(eq(activities.leadId, leadId))
      .orderBy(desc(activities.createdAt))

    return NextResponse.json({ lead, activities: leadActivities })
  } catch (error) {
    console.error('GET /api/leads/[id] error:', error)
    return NextResponse.json({ error: 'Failed to fetch lead' }, { status: 500 })
  }
}

/**
 * PATCH /api/leads/[id]
 * Update stage, tags, notes, score, or other fields.
 * Creates an activity for each change.
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params
    const leadId = parseInt(id, 10)
    const body = await request.json()

    // Fetch existing lead
    const [existing] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.id, leadId), eq(leads.userId, USER_ID)))

    if (!existing) {
      return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
    }

    const activityEntries: { type: string; message: string }[] = []

    // Track stage change
    if (body.stage && body.stage !== existing.stage) {
      activityEntries.push({
        type: 'stage_changed',
        message: `Stage changed from ${existing.stage} to ${body.stage}`,
      })
    }

    // Track tags change
    if (body.tags && JSON.stringify(body.tags) !== JSON.stringify(existing.tags)) {
      activityEntries.push({
        type: 'tagged',
        message: `Tags updated to [${(body.tags as string[]).join(', ')}]`,
      })
    }

    // Track notes change
    if (body.notes !== undefined && body.notes !== existing.notes) {
      activityEntries.push({
        type: 'note',
        message: 'Notes updated',
      })
    }

    // Track score override change
    if (body.scoreOverride !== undefined && body.scoreOverride !== existing.scoreOverride) {
      activityEntries.push({
        type: 'scored',
        message: `Score manually set to ${body.scoreOverride}`,
      })
    }

    // Build update payload (only include provided fields)
    const updateData: Record<string, unknown> = { updatedAt: new Date() }
    if (body.stage !== undefined) updateData.stage = body.stage
    if (body.tags !== undefined) updateData.tags = body.tags
    if (body.notes !== undefined) updateData.notes = body.notes
    if (body.score !== undefined) updateData.score = body.score
    if (body.scoreOverride !== undefined) updateData.scoreOverride = body.scoreOverride
    if (body.disqualifyReason !== undefined) updateData.disqualifyReason = body.disqualifyReason

    const [updated] = await db
      .update(leads)
      .set(updateData)
      .where(and(eq(leads.id, leadId), eq(leads.userId, USER_ID)))
      .returning()

    // Insert activities for tracked changes
    for (const entry of activityEntries) {
      await db.insert(activities).values({
        userId: USER_ID,
        leadId,
        type: entry.type,
        message: entry.message,
      })
    }

    return NextResponse.json({ lead: updated })
  } catch (error) {
    console.error('PATCH /api/leads/[id] error:', error)
    return NextResponse.json({ error: 'Failed to update lead' }, { status: 500 })
  }
}

/**
 * DELETE /api/leads/[id]
 * Delete a single lead and its activities.
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params
    const leadId = parseInt(id, 10)

    const [existing] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.id, leadId), eq(leads.userId, USER_ID)))

    if (!existing) {
      return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
    }

    // Delete associated activities first
    await db.delete(activities).where(eq(activities.leadId, leadId))

    // Delete the lead
    await db
      .delete(leads)
      .where(and(eq(leads.id, leadId), eq(leads.userId, USER_ID)))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('DELETE /api/leads/[id] error:', error)
    return NextResponse.json({ error: 'Failed to delete lead' }, { status: 500 })
  }
}
