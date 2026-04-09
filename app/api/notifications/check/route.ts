import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { todoDB } from '@/lib/db'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const reminders = todoDB.findDueReminders(session.userId)

  for (const todo of reminders) {
    todoDB.updateNotificationSent(todo.id)
  }

  return NextResponse.json(reminders)
}
