import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { lists, leads, activities } from '@/lib/db/schema'
import { eq, and, inArray } from 'drizzle-orm'

// TODO: Replace with real auth when wired up
const USER_ID = 'local-user'

type RouteParams = { params: Promise<{ id: string }> }

/**
 * PATCH /api/lists/[id]
 * Rename or recolor a list.
 * Body: { name?: string, description?: string, color?: string }
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params
    const listId = parseInt(id, 10)
    const body = await request.json()

    const [existing] = await db
      .select()
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, USER_ID)))

    if (!existing) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const updateData: Record<string, unknown> = { updatedAt: new Date() }
    if (body.name !== undefined) updateData.name = body.name.trim()
    if (body.description !== undefined) updateData.description = body.description
    if (body.color !== undefined) updateData.color = body.color

    const [updated] = await db
      .update(lists)
      .set(updateData)
      .where(and(eq(lists.id, listId), eq(lists.userId, USER_ID)))
      .returning()

    return NextResponse.json(updated)
  } catch (error) {
    console.error('PATCH /api/lists/[id] error:', error)
    return NextResponse.json({ error: 'Failed to update list' }, { status: 500 })
  }
}

/**
 * DELETE /api/lists/[id]
 * Delete a list and cascade-delete all its leads and their activities.
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params
    const listId = parseInt(id, 10)

    const [existing] = await db
      .select()
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, USER_ID)))

    if (!existing) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    // Find all lead IDs in this list to cascade-delete activities
    const listLeads = await db
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.listId, listId), eq(leads.userId, USER_ID)))

    const leadIds = listLeads.map((l) => l.id)

    // Delete activities for all leads in this list
    if (leadIds.length > 0) {
      await db
        .delete(activities)
        .where(inArray(activities.leadId, leadIds))
    }

    // Delete all leads in the list
    await db
      .delete(leads)
      .where(and(eq(leads.listId, listId), eq(leads.userId, USER_ID)))

    // Delete the list itself
    await db
      .delete(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, USER_ID)))

    return NextResponse.json({ success: true, deletedLeads: leadIds.length })
  } catch (error) {
    console.error('DELETE /api/lists/[id] error:', error)
    return NextResponse.json({ error: 'Failed to delete list' }, { status: 500 })
  }
}
