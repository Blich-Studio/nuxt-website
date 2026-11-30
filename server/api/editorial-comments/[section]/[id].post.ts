export default defineEventHandler(async event => {
  const { section, id } = getRouterParams(event)
  if (!id || !/^[a-f\d-]{36}$/i.test(id) || (section !== 'articles' && section !== 'projects')) throw createError({ statusCode: 404 })
  const body = await readBody<Record<string, unknown>>(event)
  return editorialGateway(event, 'comments/guest/' + section + '/' + id, body)
})
