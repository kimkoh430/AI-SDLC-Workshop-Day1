import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { todoDB, subtaskDB, tagDB } from '@/lib/db'

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  try {
    const data = await request.json()
    if (!Array.isArray(data)) {
      return NextResponse.json({ error: 'Invalid format: expected an array of todos' }, { status: 400 })
    }

    let imported = 0
    for (const item of data) {
      if (!item.title || !item.title.trim()) continue

      const todo = todoDB.create(session.userId, {
        title: item.title,
        priority: ['high', 'medium', 'low'].includes(item.priority) ? item.priority : 'medium',
        due_date: item.due_date || null,
        is_recurring: item.is_recurring ? 1 : 0,
        recurrence_pattern: item.recurrence_pattern || null,
        reminder_minutes: item.reminder_minutes ?? null,
      })

      if (item.is_completed) {
        todoDB.update(todo.id, { is_completed: 1 })
      }

      if (Array.isArray(item.subtasks)) {
        for (const st of item.subtasks) {
          if (st.title && st.title.trim()) {
            const subtask = subtaskDB.create(todo.id, st.title)
            if (st.is_completed) {
              subtaskDB.update(subtask.id, { is_completed: 1 })
            }
          }
        }
      }

      if (Array.isArray(item.tags)) {
        const tagIds: number[] = []
        for (const t of item.tags) {
          if (!t.name) continue
          let tag = tagDB.findByName(session.userId, t.name)
          if (!tag) {
            tag = tagDB.create(session.userId, t.name, t.color || '#3B82F6')
          }
          tagIds.push(tag.id)
        }
        if (tagIds.length > 0) {
          tagDB.setTagsForTodo(todo.id, tagIds)
        }
      }

      imported++
    }

    return NextResponse.json({ success: true, imported })
  } catch {
    return NextResponse.json({ error: 'Failed to import todos' }, { status: 500 })
  }
}
