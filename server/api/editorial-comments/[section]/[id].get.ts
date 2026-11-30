export default defineEventHandler(event => {
  const { section, id } = getRouterParams(event)
  if (!id || !/^[a-f\d-]{36}$/i.test(id) || (section !== 'articles' && section !== 'projects')) throw createError({ statusCode: 404 })
  const field = section === 'articles' ? 'articleId' : 'projectId'
  const page = Math.max(1, Math.min(1000, Number.parseInt(String(getQuery(event).page), 10) || 1))
  return editorialGateway(event, 'comments?' + field + '=' + id + '&status=approved&limit=20&page=' + page)
})
