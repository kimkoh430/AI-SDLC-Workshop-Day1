import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { tagDB } from '@/lib/db'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  return NextResponse.json(tagDB.findByUser(session.userId))
}

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const { name, color } = await request.json()
  if (!name || !name.trim()) {
    return NextResponse.json({ error: 'Tag name is required' }, { status: 400 })
  }

  const existing = tagDB.findByName(session.userId, name.trim())
  if (existing) {
    return NextResponse.json({ error: 'Tag already exists' }, { status: 409 })
  }

  const tag = tagDB.create(session.userId, name, color || '#3B82F6')
  return NextResponse.json(tag, { status: 201 })
}
