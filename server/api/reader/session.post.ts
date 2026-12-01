import type { ReaderSession } from '~/types/reader'

// The one place a Firebase ID token enters the site: it is forwarded once to the
// gateway's exchange and never stored. The platform tokens that come back stay in
// HttpOnly cookies.
export default defineEventHandler(async (event): Promise<ReaderSession> => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  requireSameOrigin(event)
  const body = await readBody<{ idToken?: unknown }>(event).catch(() => undefined)
  const idToken = body?.idToken
  if (typeof idToken !== 'string' || !idToken || idToken.length > 8192) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request' })
  }

  const base = readerGatewayBase(event)
  const reply = await gatewayRequest(base, 'reader-auth/exchange', { body: { idToken } })
  const tokens = reply.status === 200 ? toReaderTokens(reply.data) : null
  if (!tokens?.refreshToken) {
    const refused = reply.status >= 400 && reply.status < 500
    if (reply.retryAfter) setResponseHeader(event, 'Retry-After', reply.retryAfter)
    throw createError({
      statusCode: refused ? reply.status : 503,
      statusMessage: 'Sign-in failed',
      data: { code: (refused && gatewayErrorCode(reply.data)) || 'READER_SIGN_IN_UNAVAILABLE' },
    })
  }

  // Signing in again from a browser that still holds a session ends the old one.
  const previous = heldReaderTokens(event).refreshToken
  if (previous) await gatewayRequest(base, 'reader-auth/sign-out', { body: { refreshToken: previous } })

  writeCookies(event, sessionCookies(tokens, useSecureCookies(event)))
  return { signedIn: true, reader: tokens.reader }
})
