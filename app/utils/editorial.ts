import type { Catalog, EditorialArticle, EditorialProject } from '~/types/editorial'
import { safeWebUrl } from './render-markdown'

export function challengeGames(catalog: Catalog, challenge: EditorialProject): EditorialProject[] {
  return catalog.projects.filter(project => project.type === 'game' && project.challenge_id === challenge.id)
    .sort((a, b) => (a.challenge_order ?? Infinity) - (b.challenge_order ?? Infinity) || a.slug.localeCompare(b.slug))
}

export function challengeProgress(catalog: Catalog, challenge: EditorialProject) {
  const games = challengeGames(catalog, challenge)
  const completed = games.filter(game => game.lifecycle === 'released').length
  return { games, completed, target: challenge.target, percentage: challenge.target ? Math.min(100, completed / challenge.target * 100) : undefined }
}

export function articleProjects(catalog: Catalog, article: EditorialArticle): EditorialProject[] {
  const byId = new Map(catalog.projects.map(project => [project.id, project]))
  const linked = new Map<string, EditorialProject>()
  for (const id of article.project_ids) {
    const project = byId.get(id)
    if (!project) continue
    linked.set(id, project)
    const parent = project.challenge_id && byId.get(project.challenge_id)
    if (parent && parent.type === 'challenge') linked.set(parent.id, parent)
  }
  return [...linked.values()]
}

export function projectArticles(catalog: Catalog, project: EditorialProject): EditorialArticle[] {
  const ids = new Set([project.id, ...challengeGames(catalog, project).map(game => game.id)])
  return catalog.articles.filter(article => article.project_ids.some(id => ids.has(id)))
}

export function seriesArticles(catalog: Catalog, seriesId: string) {
  return catalog.articles.filter(article => article.series_id === seriesId)
    .sort((a, b) => (a.series_order ?? Infinity) - (b.series_order ?? Infinity) || a.slug.localeCompare(b.slug))
}

export function relatedArticles(catalog: Catalog, article: EditorialArticle): EditorialArticle[] {
  const relatedProjects = (value: EditorialArticle) => new Set(value.project_ids.flatMap(id => {
    const parent = catalog.projects.find(project => project.id === id)?.challenge_id
    return parent ? [id, parent] : [id]
  }))
  const projects = relatedProjects(article)
  function priority(candidate: EditorialArticle) {
    if (article.series_id && candidate.series_id === article.series_id) return 4
    if ([...relatedProjects(candidate)].some(id => projects.has(id))) return 3
    if (candidate.tag_ids.some(id => article.tag_ids.includes(id))) return 2
    if (article.category_id && candidate.category_id === article.category_id) return 1
    return 0
  }
  return catalog.articles.filter(candidate => candidate.id !== article.id && priority(candidate) > 0)
    .sort((a, b) => priority(b) - priority(a)).slice(0, 4)
}

export function editorialDate(date?: string): string {
  if (!date) return ''
  const value = new Date(date)
  return Number.isFinite(value.valueOf()) ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(value) : ''
}

export function editorialMedia(url?: string | null): string | undefined {
  if (!url) return undefined
  if (/^\/(?!\/)[a-zA-Z0-9/?#%&=_.+-]*$/.test(url)) return url
  return safeWebUrl(url)
}

export function listingPage(query: unknown): number {
  const page = typeof query === 'string' && /^[1-9]\d*$/.test(query) ? Number(query) : 1
  return Number.isSafeInteger(page) ? page : 1
}
