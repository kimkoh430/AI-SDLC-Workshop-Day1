import { NextRequest, NextResponse } from 'next/server'
import { generateRegistrationOptions } from '@simplewebauthn/server'
import { userDB, authenticatorDB } from '@/lib/db'

const rpName = 'Todo App'

export async function POST(request: NextRequest) {
  const { username } = await request.json()
  if (!username || !username.trim()) {
    return NextResponse.json({ error: 'Username is required' }, { status: 400 })
  }

  let user = userDB.findByUsername(username.trim())
  if (!user) {
    user = userDB.create(username.trim())
  }

  const existingAuthenticators = authenticatorDB.findByUserId(user.id)
  const rpID = new URL(request.url).hostname

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: new TextEncoder().encode(String(user.id)),
    userName: user.username,
    attestationType: 'none',
    excludeCredentials: existingAuthenticators.map((auth) => ({
      id: auth.credential_id,
      transports: auth.transports ? JSON.parse(auth.transports) : undefined,
    })),
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
    },
  })

  const response = NextResponse.json(options)
  response.cookies.set('webauthn_challenge', JSON.stringify({
    challenge: options.challenge,
    userId: user.id,
  }), { httpOnly: true, secure: false, sameSite: 'lax', path: '/', maxAge: 300 })

  return response
}
