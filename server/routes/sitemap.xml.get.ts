import type { Catalog, Seo } from '~/types/editorial'
import { xmlEscape } from '../utils/editorial-xml'

export default defineEventHandler(async event => {
  const catalog = await editorialGateway<Catalog>(event, 'public-content')
  const origin = useRuntimeConfig(event).public.siteOrigin
  const pagePaths: Record<string, string> = { home: '/', blog: '/blog', projects: '/projects', about: '/about', contact: '/contact', privacy: '/privacy' }
  const entries: string[] = []
  function add(path: string, seo?: Seo, updated?: string) {
    if (seo?.noIndex ?? catalog.settings?.seo.noIndex) return
    const url = seo?.canonicalUrl || origin + path
    const date = updated && Number.isFinite(new Date(updated).valueOf()) ? new Date(updated).toISOString() : undefined
    entries.push(`<url><loc>${xmlEscape(url)}</loc>${date ? '<lastmod>' + date + '</lastmod>' : ''}</url>`)
  }
  for (const page of catalog.pages) {
    const path = Object.hasOwn(pagePaths, page.slug) ? pagePaths[page.slug] : undefined
    if (path) add(path, page.seo)
  }
  for (const project of catalog.projects) add('/projects/' + encodeURIComponent(project.slug), project.seo, project.updated_at)
  for (const article of catalog.articles) add('/blog/' + encodeURIComponent(article.slug), article.seo, article.updated_at)
  const categoryIds = new Set(catalog.articles.map(article => article.category_id))
  for (const category of catalog.categories) {
    if (categoryIds.has(category.id)) add('/blog/category/' + encodeURIComponent(category.slug), category.seo)
  }
  for (const series of catalog.series) add('/series/' + encodeURIComponent(series.slug), series.seo)
  setResponseHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join('')}</urlset>`
})
