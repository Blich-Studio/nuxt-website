// A signed-in reader posts a comment or a one-level reply under a published
// article or project. The only comment write on this site: it forwards to one
// gateway route as the reader, and the author is whoever the session names,
// never anything in the body.
// Note: the answer is only the new comment's id. The page reads the comment back
// through the anonymous list, the same way every visitor does.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_LENGTH = 3000

export default defineEventHandler(async (event): Promise<{ id: string; parentId: string | null }> => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  requireSameOrigin(event)
  const { section, id } = getRouterParams(event)
  if (!id || !UUID.test(id) || (section !== 'articles' && section !== 'projects')) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }

  const body = await readBody<unknown>(event).catch(() => undefined)
  const invalid = () => createError({ statusCode: 400, statusMessage: 'Invalid request', data: { code: 'COMMENT_INVALID' } })
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid()
  const { content, parentId, ...unknown } = body as Record<string, unknown>
  if (Object.keys(unknown).length) throw invalid()
  const text = typeof content === 'string' ? content.trim() : ''
  if (!text || text.length > MAX_LENGTH) throw invalid()
  if (parentId !== undefined && (typeof parentId !== 'string' || !UUID.test(parentId))) throw invalid()

  const created = await readerGateway<{ id?: unknown; parentId?: unknown }>(event, 'reader-comments', {
    method: 'POST',
    body: {
      content: text,
      [section === 'articles' ? 'articleId' : 'projectId']: id,
      ...(parentId ? { parentId } : {}),
    },
  })
  setResponseStatus(event, 201)
  return {
    id: typeof created?.id === 'string' ? created.id : '',
    parentId: typeof created?.parentId === 'string' ? created.parentId : null,
  }
})
