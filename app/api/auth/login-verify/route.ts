import { NextRequest, NextResponse } from 'next/server'
import { verifyAuthenticationResponse } from '@simplewebauthn/server'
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

  const credentialId = body.id
  const authenticator = authenticatorDB.findByCredentialId(credentialId)
  if (!authenticator || authenticator.user_id !== userId) {
    return NextResponse.json({ error: 'Authenticator not found' }, { status: 400 })
  }

  try {
    const verification = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
      authenticator: {
        credentialID: authenticator.credential_id,
        credentialPublicKey: isoBase64URL.toBuffer(authenticator.credential_public_key),
        counter: authenticator.counter ?? 0,
        transports: authenticator.transports ? JSON.parse(authenticator.transports) : undefined,
      },
    })

    if (!verification.verified) {
      return NextResponse.json({ error: 'Verification failed' }, { status: 400 })
    }

    authenticatorDB.updateCounter(
      authenticator.credential_id,
      verification.authenticationInfo.newCounter
    )

    const response = NextResponse.json({ verified: true })
    response.cookies.delete('webauthn_challenge')
    await createSession(userId, response)
    return response
  } catch (err) {
    console.error('Authentication verification failed:', err)
    return NextResponse.json({ error: 'Verification failed' }, { status: 400 })
  }
}
