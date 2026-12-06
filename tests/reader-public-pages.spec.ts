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
      'server/routes/feed.xml.get.ts',
      'server/routes/sitemap.xml.get.ts',
    ]
    for (const path of sources) {
      expect(readFileSync(path, 'utf8'), path)
        .not.toMatch(/readerGateway|heldReaderTokens|getCookie|parseCookies|getRequestHeaders?\b|getHeaders?\b|authorization|blich_/i)
    }
  })

  it('reads the comment list with the same gateway request whoever asks', async () => {
    site = await startSite(routes, () => ({ data: { data: [], meta: { totalPages: 0 } } }))
    const path = '/api/editorial-comments/articles/' + articleId + '?page=2'
    await site.request(path)
    await site.request(path, { headers: signedIn })
    expect(site.calls.map(call => [call.method, call.url])).toEqual(Array(2).fill([
      'GET',
      'http://gateway.test/comments?articleId=' + articleId + '&status=approved&limit=20&page=2',
    ]))
  })

  it('renders the comment list for everyone and everything about the reader only in the browser', () => {
    // The list itself is server-rendered from the anonymous read.
    const thread = readFileSync('app/components/CommentThread.vue', 'utf8')
    expect(thread).toMatch(/await useFetch<CommentPage>\(endpoint/)
    expect(thread).toMatch(/'\/api\/editorial-comments\/'/)
    // Outside <ClientOnly> nothing knows the reader: no form, no prompt, no Reply, no "You".
    for (const path of ['app/components/CommentThread.vue', 'app/components/CommentEntry.vue', 'app/pages/blog/[id].vue', 'app/pages/projects/[id].vue']) {
      const outside = readFileSync(path, 'utf8').replace(/<ClientOnly>[\s\S]*?<\/ClientOnly>/g, '')
      expect(outside, path).not.toMatch(/useReader|CommentComposer|CommentYou|CommentOwnActions|ReaderMenu|openSignIn|<form|<textarea|<button[^>]*>\s*(?:Edit|Delete|Save)|Sign in/)
    }
    // Edit and Delete exist in one component, which the server never renders.
    const controls = />\s*(?:Edit|Delete|Save)\s*</
    expect(readFileSync('app/components/CommentOwnActions.vue', 'utf8')).toMatch(controls)
    for (const name of ['CommentThread', 'CommentEntry', 'CommentComposer', 'CommentYou']) {
      expect(readFileSync('app/components/' + name + '.vue', 'utf8'), name).not.toMatch(controls)
    }
    // What the entry and the thread keep about a change starts empty and is set only by the reader's own action.
    const entry = readFileSync('app/components/CommentEntry.vue', 'utf8')
    expect(entry).toMatch(/const editing = ref\(false\)/)
    expect(entry).toMatch(/const saved = ref<string>\(\)/)
    expect(thread).toMatch(/const removed = ref<string\[\]>\(\[\]\)/)
    expect(thread).toMatch(/const notice = ref\(''\)/)
    // The components that do know the reader are used nowhere else.
    for (const [component, users] of [
      ['CommentComposer', ['app/components/CommentThread.vue']],
      ['CommentYou', ['app/components/CommentEntry.vue']],
      ['CommentOwnActions', ['app/components/CommentEntry.vue']],
    ] as const) {
      const found = ['CommentThread', 'CommentEntry', 'CommentComposer', 'CommentYou', 'CommentOwnActions']
        .map(name => 'app/components/' + name + '.vue')
        .filter(path => readFileSync(path, 'utf8').includes('<' + component))
      expect(found, component).toEqual(users)
    }
    // Nothing about a comment in progress is written to browser storage.
    for (const name of ['CommentThread', 'CommentEntry', 'CommentComposer', 'CommentYou', 'CommentOwnActions']) {
      expect(readFileSync('app/components/' + name + '.vue', 'utf8'), name).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/)
    }
    expect(readFileSync('app/utils/comment-posting.ts', 'utf8')).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/)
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
