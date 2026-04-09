import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { tagDB, todoDB } from '@/lib/db'

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const { id } = await params
  const todo = todoDB.findById(Number(id))
  if (!todo || todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 })
  }

  const { tag_ids } = await request.json()
  if (!Array.isArray(tag_ids)) {
    return NextResponse.json({ error: 'tag_ids must be an array' }, { status: 400 })
  }

  tagDB.setTagsForTodo(Number(id), tag_ids)
  return NextResponse.json(tagDB.getTagsForTodo(Number(id)))
}
