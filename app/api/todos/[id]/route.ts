import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { todoDB, tagDB, subtaskDB } from '@/lib/db'

function calculateNextDueDate(currentDueDate: string, pattern: string): string {
  const date = new Date(currentDueDate)
  switch (pattern) {
    case 'daily': date.setDate(date.getDate() + 1); break
    case 'weekly': date.setDate(date.getDate() + 7); break
    case 'monthly': date.setMonth(date.getMonth() + 1); break
    case 'yearly': date.setFullYear(date.getFullYear() + 1); break
  }
  return date.toISOString()
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const { id } = await params
  const todo = todoDB.findById(Number(id))
  if (!todo || todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 })
  }

  return NextResponse.json({
    ...todo,
    tags: tagDB.getTagsForTodo(todo.id),
    subtasks: subtaskDB.findByTodoId(todo.id),
  })
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const { id } = await params
  const todoId = Number(id)
  const todo = todoDB.findById(todoId)
  if (!todo || todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 })
  }

  try {
    const body = await request.json()
    const { title, priority, due_date, is_completed, is_recurring, recurrence_pattern, reminder_minutes, tag_ids } = body

    if (title !== undefined && !title.trim()) {
      return NextResponse.json({ error: 'Title cannot be empty' }, { status: 400 })
    }
    if (priority && !['high', 'medium', 'low'].includes(priority)) {
      return NextResponse.json({ error: 'Invalid priority' }, { status: 400 })
    }

    // Handle recurring todo completion
    if (is_completed === 1 && !todo.is_completed && todo.is_recurring && todo.recurrence_pattern && todo.due_date) {
      const nextDueDate = calculateNextDueDate(todo.due_date, todo.recurrence_pattern)
      const currentTags = tagDB.getTagsForTodo(todoId)

      const newTodo = todoDB.create(session.userId, {
        title: todo.title,
        priority: todo.priority,
        due_date: nextDueDate,
        is_recurring: 1,
        recurrence_pattern: todo.recurrence_pattern,
        reminder_minutes: todo.reminder_minutes,
      })

      if (currentTags.length > 0) {
        tagDB.setTagsForTodo(newTodo.id, currentTags.map((t) => t.id))
      }
    }

    const updated = todoDB.update(todoId, {
      title, priority, due_date, is_completed,
      is_recurring: is_recurring !== undefined ? (is_recurring ? 1 : 0) : undefined,
      recurrence_pattern, reminder_minutes,
    })

    if (tag_ids !== undefined && Array.isArray(tag_ids)) {
      tagDB.setTagsForTodo(todoId, tag_ids)
    }

    return NextResponse.json({ ...updated, tags: tagDB.getTagsForTodo(todoId) })
  } catch (err) {
    console.error('Failed to update todo:', err)
    return NextResponse.json({ error: 'Failed to update todo' }, { status: 500 })
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const { id } = await params
  const todo = todoDB.findById(Number(id))
  if (!todo || todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 })
  }

  todoDB.delete(Number(id))
  return NextResponse.json({ success: true })
}
