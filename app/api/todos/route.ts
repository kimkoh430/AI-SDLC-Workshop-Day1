import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { todoDB, tagDB } from '@/lib/db'
import { getSingaporeNow } from '@/lib/timezone'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const todos = todoDB.findAllByUser(session.userId)
  const todosWithTags = todos.map((todo) => ({
    ...todo,
    tags: tagDB.getTagsForTodo(todo.id),
  }))
  return NextResponse.json(todosWithTags)
}

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  try {
    const body = await request.json()
    const { title, priority, due_date, is_recurring, recurrence_pattern, reminder_minutes, tag_ids } = body

    if (!title || !title.trim()) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 })
    }
    if (priority && !['high', 'medium', 'low'].includes(priority)) {
      return NextResponse.json({ error: 'Invalid priority' }, { status: 400 })
    }
    if (is_recurring && !due_date) {
      return NextResponse.json({ error: 'Recurring todos require a due date' }, { status: 400 })
    }
    if (due_date) {
      const dueDate = new Date(due_date)
      const now = getSingaporeNow()
      if (dueDate.getTime() - now.getTime() < 60000) {
        return NextResponse.json({ error: 'Due date must be at least 1 minute in the future' }, { status: 400 })
      }
    }

    const todo = todoDB.create(session.userId, {
      title, priority, due_date,
      is_recurring: is_recurring ? 1 : 0,
      recurrence_pattern: recurrence_pattern || null,
      reminder_minutes: reminder_minutes ?? null,
    })

    if (tag_ids && Array.isArray(tag_ids) && tag_ids.length > 0) {
      tagDB.setTagsForTodo(todo.id, tag_ids)
    }

    return NextResponse.json({ ...todo, tags: tagDB.getTagsForTodo(todo.id) }, { status: 201 })
  } catch (err) {
    console.error('Failed to create todo:', err)
    return NextResponse.json({ error: 'Failed to create todo' }, { status: 500 })
  }
}
