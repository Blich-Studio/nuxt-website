import { describe, expect, it } from 'vitest'
import type { Catalog, EditorialArticle, EditorialProject } from '../app/types/editorial'
import { articleProjects, challengeProgress, projectArticles, relatedArticles, seriesArticles } from '../app/utils/editorial'

const common = { title: 'Fixture title', featured: false, seo: {} }
const challenge: EditorialProject = { ...common, id: 'group', slug: 'new-group', type: 'challenge', target: 1, technologies: [] }
const game: EditorialProject = { ...common, id: 'game', slug: 'new-game', type: 'game', challenge_id: challenge.id, challenge_order: 2, lifecycle: 'released', technologies: [] }
const article: EditorialArticle = { ...common, id: 'a', slug: 'a', perex: '', read_time: 1, tag_ids: [], project_ids: [challenge.id, game.id], series_id: 'series', series_order: 3 }
const other: EditorialArticle = { ...article, id: 'b', slug: 'b', project_ids: [], series_order: 1 }
const catalog: Catalog = { settings: null, pages: [], categories: [], tags: [], series: [], projects: [challenge, game], articles: [article, other] }

describe('generic editorial derivation', () => {
  it('surfaces parent challenges once and skips unpublished relationships', () => {
    expect(articleProjects(catalog, { ...article, project_ids: [game.id, 'missing', challenge.id] })).toEqual([game, challenge])
    expect(articleProjects(catalog, { ...article, project_ids: [game.id] })).toEqual([game, challenge])
    expect(articleProjects(catalog, other)).toEqual([])
  })

  it('counts completed games from lifecycle values and represents missing or exceeded targets', () => {
    const anotherGame = { ...game, id: 'other-game', challenge_order: 1 }
    const archived = { ...game, id: 'archived', lifecycle: 'archived' }
    const progress = challengeProgress({ ...catalog, projects: [challenge, game, anotherGame, archived] }, challenge)
    expect(progress.completed).toBe(2)
    expect(progress.percentage).toBe(100)
    expect(progress.games[0]?.id).toBe('other-game')
    expect(challengeProgress(catalog, { ...challenge, target: undefined }).percentage).toBeUndefined()
  })

  it('deduplicates challenge journals and follows CMS series ordering', () => {
    expect(projectArticles(catalog, challenge)).toEqual([article])
    expect(projectArticles(catalog, game)).toEqual([article])
    expect(seriesArticles(catalog, 'series')).toEqual([other, article])
    expect(relatedArticles(catalog, article)).toEqual([other])
  })
})
