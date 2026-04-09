import { NextRequest, NextResponse } from 'next/server'
import { verifyRegistrationResponse } from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import { authenticatorDB } from '@/lib/db'
import { createSession } from '@/lib/auth'

export async function POST(request: NextRequest) {
  const challengeCookie = request.cookies.get('webauthn_challenge')?.value
  if (!challengeCookie) {
    return NextResponse.json({ error: 'Challenge not found' }, { status: 400 })
  }

  const { challenge, userId } = JSON.parse(challengeCookie)
  const body = await request.json()
  const rpID = new URL(request.url).hostname
  const origin = new URL(request.url).origin

  try {
    const verification = await verifyRegistrationResponse({
      response: body,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
    })

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json({ error: 'Verification failed' }, { status: 400 })
    }

    const { credentialID, credentialPublicKey, counter, credentialDeviceType, credentialBackedUp } = verification.registrationInfo

    authenticatorDB.create({
      user_id: userId,
      credential_id: credentialID,
      credential_public_key: isoBase64URL.fromBuffer(credentialPublicKey),
      counter: counter ?? 0,
      credential_device_type: credentialDeviceType,
      credential_backed_up: credentialBackedUp ? 1 : 0,
      transports: body.response?.transports ? JSON.stringify(body.response.transports) : undefined,
    })

    const response = NextResponse.json({ verified: true })
    response.cookies.delete('webauthn_challenge')
    await createSession(userId, response)
    return response
  } catch (err) {
    console.error('Registration verification failed:', err)
    return NextResponse.json({ error: 'Verification failed' }, { status: 400 })
  }
}
