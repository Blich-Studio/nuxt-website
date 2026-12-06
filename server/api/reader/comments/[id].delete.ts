// A signed-in reader deletes a comment they wrote, and with it the replies under
// it. It forwards to one gateway route as the reader. Whose comment it is, is
// decided there, from the session.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default defineEventHandler(async (event): Promise<null> => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  requireSameOrigin(event)
  const { id } = getRouterParams(event)
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  await readerGateway<unknown>(event, 'reader-comments/' + id.toLowerCase(), { method: 'DELETE' })
  setResponseStatus(event, 204)
  return null
})
