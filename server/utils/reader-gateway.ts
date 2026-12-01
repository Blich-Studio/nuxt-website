import type { H3Event } from 'h3'

/**
 * Calls one gateway route as the signed-in reader. Reader routes on this site
 * call only this; content reads never do.
 *
 * It sends the access token from the cookie, renews the session once when the
 * token is missing or refused, writes the rotated cookies on `event`, and retries
 * once. With no usable session it clears the cookies and throws a 401 whose
 * `data.code` is `READER_SIGNED_OUT`. Other gateway errors pass through with
 * their status and `data.code`; gateway messages are never forwarded.
 */
export async function readerGateway<T>(
  event: H3Event,
  path: string,
  options: { method?: string; body?: Record<string, unknown> } = {},
): Promise<T> {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const base = readerGatewayBase(event)
  const result = await callAsReader(
    heldReaderTokens(event),
    useSecureCookies(event),
    accessToken => gatewayRequest(base, path, { ...options, accessToken }),
    refreshToken => renewReaderSession(base, refreshToken),
  )
  writeCookies(event, result.cookies)
  if (result.ok) return result.data as T
  throw createError({
    statusCode: result.statusCode,
    statusMessage: result.statusCode === 401 ? 'Not signed in' : 'Reader request failed',
    data: { code: result.code },
  })
}
