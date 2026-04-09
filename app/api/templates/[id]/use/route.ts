import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { templateDB, todoDB, subtaskDB } from '@/lib/db'

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const { id } = await params
  const template = templateDB.findById(Number(id))
  if (!template || template.user_id !== session.userId) {
    return NextResponse.json({ error: 'Template not found' }, { status: 404 })
  }

  const todo = todoDB.create(session.userId, {
    title: template.title_template,
    priority: template.priority,
    is_recurring: template.is_recurring,
    recurrence_pattern: template.recurrence_pattern,
    reminder_minutes: template.reminder_minutes,
  })

  if (template.subtasks_json) {
    try {
      const subtasks = JSON.parse(template.subtasks_json) as { title: string; position: number }[]
      for (const st of subtasks) {
        subtaskDB.create(todo.id, st.title)
      }
    } catch {
      // invalid JSON, skip subtasks
    }
  }

  return NextResponse.json(todo, { status: 201 })
}
