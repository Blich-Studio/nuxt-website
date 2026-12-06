// A signed-in reader changes the text of a comment they wrote. It forwards to one
// gateway route as the reader. Whose comment it is, is decided there, from the
// session: this route sends the text and nothing else.
// Note: the answer is only the comment's id. The page reads the text back
// through the anonymous list, the same way every visitor does.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_LENGTH = 3000

export default defineEventHandler(async (event): Promise<{ id: string }> => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  requireSameOrigin(event)
  const { id } = getRouterParams(event)
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  const body = await readBody<unknown>(event).catch(() => undefined)
  const invalid = () => createError({ statusCode: 400, statusMessage: 'Invalid request', data: { code: 'COMMENT_INVALID' } })
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid()
  const { content, ...unknown } = body as Record<string, unknown>
  if (Object.keys(unknown).length) throw invalid()
  const text = typeof content === 'string' ? content.trim() : ''
  if (!text || text.length > MAX_LENGTH) throw invalid()

  await readerGateway<unknown>(event, 'reader-comments/' + id.toLowerCase(), { method: 'PATCH', body: { content: text } })
  return { id: id.toLowerCase() }
})
