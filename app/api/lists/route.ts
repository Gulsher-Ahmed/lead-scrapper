import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { lists, leads } from '@/lib/db/schema'
import { eq, desc, sql } from 'drizzle-orm'

// TODO: Replace with real auth when wired up
const USER_ID = 'local-user'

/**
 * GET /api/lists
 * Fetch all lists for the current user, with lead counts.
 */
export async function GET() {
  try {
    const results = await db
      .select({
        id: lists.id,
        userId: lists.userId,
        name: lists.name,
        description: lists.description,
        color: lists.color,
        createdAt: lists.createdAt,
        updatedAt: lists.updatedAt,
        leadCount: sql<number>`cast(count(${leads.id}) as integer)`,
      })
      .from(lists)
      .leftJoin(leads, eq(leads.listId, lists.id))
      .where(eq(lists.userId, USER_ID))
      .groupBy(lists.id)
      .orderBy(desc(lists.createdAt))

    return NextResponse.json({ lists: results })
  } catch (error) {
    console.error('GET /api/lists error:', error)
    return NextResponse.json({ error: 'Failed to fetch lists' }, { status: 500 })
  }
}

/**
 * POST /api/lists
 * Create a new list.
 * Body: { name: string, description?: string, color?: string }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { name, description, color } = body as {
      name: string
      description?: string
      color?: string
    }

    if (!name || !name.trim()) {
      return NextResponse.json(
        { error: 'name is required' },
        { status: 400 }
      )
    }

    const [newList] = await db
      .insert(lists)
      .values({
        userId: USER_ID,
        name: name.trim(),
        description: description || null,
        color: color || 'emerald',
      })
      .returning()

    return NextResponse.json({ list: newList }, { status: 201 })
  } catch (error) {
    console.error('POST /api/lists error:', error)
    return NextResponse.json({ error: 'Failed to create list' }, { status: 500 })
  }
}
