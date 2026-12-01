import type { ReaderSession } from '~/types/reader'

export default defineEventHandler(async (event): Promise<ReaderSession> => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  requireSameOrigin(event)
  const { refreshToken } = heldReaderTokens(event)
  // The cookies go whatever the gateway answers.
  writeCookies(event, clearedCookies(useSecureCookies(event)))
  if (refreshToken) {
    const reply = await gatewayRequest(readerGatewayBase(event), 'reader-auth/sign-out', { body: { refreshToken } })
    if (reply.status !== 200) console.error(`reader_sign_out_failed status=${reply.status}`)
  }
  return { signedIn: false }
})
