import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { startSite, type GatewayCall } from './support/site-harness'

// Public reads stay anonymous: whatever the browser sends, the gateway sees the
// same request, and the answer does not depend on who is signed in.

const catalog = {
  settings: { name: 'Fixture Studio', description: 'Fixture', links: [], seo: {} },
  pages: [{ slug: 'blog', title: 'Workshop', sections: [], actions: [], seo: {} }],
  categories: [], series: [], tags: [], projects: [],
  articles: [{ id: 'a', slug: 'fixture-article', title: 'Fixture article', perex: 'Fixture', featured: false, read_time: 1, project_ids: [], tag_ids: [], seo: {} }],
}
const articleId = '7f0c1c1e-4b56-4a6e-9d70-0d1f3a0f6f11'
const routes = [
  { method: 'get' as const, path: '/api/content', module: '../../server/api/content/index.get.ts' },
  { method: 'get' as const, path: '/api/content/:section/:slug', module: '../../server/api/content/[section]/[slug].get.ts' },
  { method: 'get' as const, path: '/api/editorial-comments/:section/:id', module: '../../server/api/editorial-comments/[section]/[id].get.ts' },
  { method: 'get' as const, path: '/feed.xml', module: '../../server/routes/feed.xml.get.ts' },
  { method: 'get' as const, path: '/sitemap.xml', module: '../../server/routes/sitemap.xml.get.ts' },
]
const publicPaths = [
  '/api/content',
  '/api/content/articles/fixture-article',
  '/api/editorial-comments/articles/' + articleId,
  '/feed.xml',
  '/sitemap.xml',
]
const signedIn = {
  cookie: 'blich_access=READER-ACCESS-TOKEN; blich_refresh=READER-REFRESH-TOKEN',
  authorization: 'Bearer READER-ACCESS-TOKEN',
}

describe('public reads with a signed-in reader', () => {
  let site: Awaited<ReturnType<typeof startSite>> | undefined
  afterEach(async () => {
    await site?.close()
    site = undefined
  })

  it.each(publicPaths)('%s reaches the gateway with no cookie, token or header of any kind', async path => {
    site = await startSite(routes, () => ({ data: catalog }))
    const anonymous = await site.request(path)
    const reader = await site.request(path, { headers: signedIn })

    expect(anonymous.status).toBe(200)
    expect(await reader.text()).toBe(await anonymous.text())
    expect(reader.headers.get('cache-control')).toBe('no-store')
    expect(reader.headers.getSetCookie()).toEqual([])

    expect(site.calls).toHaveLength(2)
    const [first, second] = site.calls as [GatewayCall, GatewayCall]
    expect(second.url).toBe(first.url)
    for (const call of site.calls) {
      expect(call.options).not.toHaveProperty('headers')
      expect(call.options).not.toHaveProperty('credentials')
      expect(JSON.stringify(call)).not.toMatch(/READER-|blich_access|blich_refresh|authorization|cookie/i)
    }
  })

  it('keeps reader cookies and tokens out of the source of every public read', () => {
    const sources = [
      'server/utils/editorial-gateway.ts',
      'server/api/content/index.get.ts',
      'server/api/content/[section]/[slug].get.ts',
      'server/api/editorial-comments/[section]/[id].get.ts',
      'server/api/editorial-comments/[section]/[id].post.ts',
      'server/routes/feed.xml.get.ts',
      'server/routes/sitemap.xml.get.ts',
    ]
    for (const path of sources) {
      expect(readFileSync(path, 'utf8'), path)
        .not.toMatch(/readerGateway|heldReaderTokens|getCookie|parseCookies|getRequestHeaders?\b|getHeaders?\b|authorization|blich_/i)
    }
  })

  it('never resolves the reader while rendering on the server', () => {
    const composable = readFileSync('app/composables/useReader.ts', 'utf8')
    expect(composable).toMatch(/if \(!import\.meta\.client\) return Promise\.resolve\(\)/)
    for (const path of ['app/components/Navigation.vue', 'app/app.vue']) {
      const source = readFileSync(path, 'utf8')
      const outside = source.replace(/<ClientOnly>[\s\S]*?<\/ClientOnly>/g, '')
      expect(outside, path).not.toMatch(/ReaderMenu|ReaderSignInDialog|useReader/)
    }
    const pages = readFileSync('app/middleware/editorial.global.ts', 'utf8')
    expect(pages).not.toMatch(/reader/i)
  })
})
