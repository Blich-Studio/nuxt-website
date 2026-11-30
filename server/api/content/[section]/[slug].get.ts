export default defineEventHandler(event => {
  const section = getRouterParam(event, 'section')
  const slug = getRouterParam(event, 'slug')
  if ((section !== 'articles' && section !== 'projects') || !slug) throw createError({ statusCode: 404 })
  return editorialGateway(event, 'public-content/' + section + '/' + encodeURIComponent(slug))
})
