import type { Catalog } from '~/types/editorial'
import { xmlEscape } from '../utils/editorial-xml'

export default defineEventHandler(async event => {
  const catalog = await editorialGateway<Catalog>(event, 'public-content')
  const origin = useRuntimeConfig(event).public.siteOrigin
  const workshop = catalog.pages.find(page => page.slug === 'blog')
  const title = workshop?.seo.title || workshop?.title || catalog.settings?.name || 'RSS'
  const description = workshop?.seo.description || workshop?.introduction || catalog.settings?.description || ''
  const items = catalog.articles.map(article => {
    const link = xmlEscape(origin + '/blog/' + encodeURIComponent(article.slug))
    const date = article.published_at ? new Date(article.published_at).toUTCString() : ''
    return `<item><title>${xmlEscape(article.title)}</title><link>${link}</link><guid isPermaLink="true">${link}</guid><description>${xmlEscape(article.perex)}</description>${date ? '<pubDate>' + date + '</pubDate>' : ''}</item>`
  }).join('')
  setResponseHeader(event, 'Content-Type', 'application/rss+xml; charset=utf-8')
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${xmlEscape(title)}</title><link>${xmlEscape(origin + '/blog')}</link><description>${xmlEscape(description)}</description><language>en</language><atom:link href="${xmlEscape(origin + '/feed.xml')}" rel="self" type="application/rss+xml"/>${items}</channel></rss>`
})
