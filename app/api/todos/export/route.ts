import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { todoDB, subtaskDB, tagDB } from '@/lib/db'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const todos = todoDB.findAllByUser(session.userId)
  const exportData = todos.map((todo) => ({
    ...todo,
    subtasks: subtaskDB.findByTodoId(todo.id),
    tags: tagDB.getTagsForTodo(todo.id).map((t) => ({ name: t.name, color: t.color })),
  }))

  return NextResponse.json(exportData, {
    headers: {
      'Content-Disposition': `attachment; filename="todos-${new Date().toISOString().split('T')[0]}.json"`,
      'Content-Type': 'application/json',
    },
  })
}
