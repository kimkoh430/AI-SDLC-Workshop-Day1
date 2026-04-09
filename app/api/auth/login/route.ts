import { NextRequest, NextResponse } from 'next/server'
import { userDB } from '@/lib/db'
import { createSession } from '@/lib/auth'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { username } = body

    if (!username || !username.trim()) {
      return NextResponse.json(
        { error: 'Username is required' },
        { status: 400 }
      )
    }

    const trimmed = username.trim()
    let user = userDB.findByUsername(trimmed)

    if (!user) {
      user = userDB.create(trimmed)
    }

    await createSession(user.id)

    return NextResponse.json({ id: user.id, username: user.username })
  } catch (error) {
    console.error('Login error:', error)
    return NextResponse.json(
      { error: 'Login failed' },
      { status: 500 }
    )
  }
}
