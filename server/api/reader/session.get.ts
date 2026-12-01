import type { ReaderSession } from '~/types/reader'

// Who is signed in, for the browser. Pages are rendered without this; it is
// asked for after load, so server-rendered HTML never depends on the reader.
export default defineEventHandler(async (event): Promise<ReaderSession> => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const held = heldReaderTokens(event)
  if (!held.accessToken && !held.refreshToken) return { signedIn: false }
  try {
    const reader = toReader(await readerGateway(event, 'reader-auth/me'))
    return reader ? { signedIn: true, reader } : { signedIn: false }
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 401) return { signedIn: false }
    throw createError({ statusCode: 503, statusMessage: 'Reader service unavailable' })
  }
})
