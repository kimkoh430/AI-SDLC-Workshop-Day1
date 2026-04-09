import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { templateDB } from '@/lib/db'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  return NextResponse.json(templateDB.findByUser(session.userId))
}

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const body = await request.json()
  if (!body.name || !body.name.trim()) {
    return NextResponse.json({ error: 'Template name is required' }, { status: 400 })
  }
  if (!body.title_template || !body.title_template.trim()) {
    return NextResponse.json({ error: 'Title template is required' }, { status: 400 })
  }

  const template = templateDB.create(session.userId, body)
  return NextResponse.json(template, { status: 201 })
}
