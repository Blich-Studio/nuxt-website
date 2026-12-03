const assert = require('node:assert/strict')
const { existsSync } = require('node:fs')
const { readdir, readFile } = require('node:fs/promises')
const http = require('node:http')
const { pathToFileURL } = require('node:url')
// Run against freshly built sibling repositories. The entire database is in memory.
const root = process.argv[2]
if (!root) throw new Error('Provide the absolute path to the multi-repository checkout')
const pglitePackage = process.env.EDITORIAL_AUDIT_PGLITE || '@electric-sql/pglite'
const injectorPackage = process.env.EDITORIAL_AUDIT_HTTP_INJECTOR || root + '/jwks-service/node_modules/light-my-request'
const api = process.env.EDITORIAL_AUDIT_API || root + '/api-gateway'
const builtApi = existsSync(api + '/dist/app.module.js') ? api + '/dist' : api + '/dist/src'
const publicSite = process.env.EDITORIAL_AUDIT_SITE || root + '/nuxt-website'
async function run() {
  const { PGlite } = await import(pglitePackage)
  const { pgcrypto } = await import(process.env.EDITORIAL_AUDIT_PGCRYPTO || '@electric-sql/pglite/contrib/pgcrypto')
  const db = await PGlite.create({ extensions: { pgcrypto } })
  const migrations = api + '/database/migrations'
  let legacyArticle
  for (const filename of (await readdir(migrations)).sort()) {
    if (filename === '012_editorial_content.sql') {
      const legacy = await db.query("INSERT INTO users (email,nickname,password_hash,is_verified,role) VALUES ('legacy@example.test','legacy','placeholder',true,'writer') RETURNING id")
      const author = legacy.rows[0].id
      const item = await db.query("INSERT INTO projects (title,slug,description,author_id,status) VALUES ('Legacy game','legacy-game','Original game body',$1,'published') RETURNING id", [author])
      await db.query("INSERT INTO articles (title,slug,perex,content,author_id,status,published_at,project_id) VALUES ('Legacy note','legacy-note','Legacy excerpt','Original article body',$1,'published','2025-01-03T00:00:00Z',$2)", [author, item.rows[0].id])
      legacyArticle = { author, project: item.rows[0].id }
    }
    await db.exec(await readFile(migrations + '/' + filename, 'utf8'))
  }
  const upgraded = (await db.query("SELECT slug, content, status, project_id, published_at::text FROM articles WHERE slug = 'legacy-note'")).rows[0]
  assert.equal(upgraded.slug, 'legacy-note')
  assert.equal(upgraded.content, 'Original article body')
  assert.equal(upgraded.status, 'published')
  assert.equal(upgraded.project_id, legacyArticle.project)
  assert.ok(upgraded.published_at.startsWith('2025-01-03'))
  await db.query('DELETE FROM users WHERE id = $1', [legacyArticle.author])
  console.log('PASS upgrade — a preexisting published article, slug, body, date and project link survived migration')
  const editor = (await db.query("INSERT INTO users (email,nickname,display_name,password_hash,is_verified,role) VALUES ('audit@example.test','editor','Audit Editor','placeholder',true,'admin') RETURNING id")).rows[0].id
  process.env.NUXT_API_URL = 'http://isolated-cms.test'
  process.env.JWKS_URL = 'http://isolated-jwks.test/.well-known/jwks.json'
  process.env.JWKS_TOKEN_ENDPOINT = 'http://isolated-jwks.test/token'; process.env.JWKS_TOKEN_API_KEY = 'isolated-audit'
  process.env.JWT_ISSUER = 'audit-issuer'
  process.env.JWT_AUDIENCE = 'audit-audience'
  process.env.NODE_ENV = 'test'
  const { generateKeyPair, exportJWK, SignJWT } = require(api + '/node_modules/jose')
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const publicJwk = { ...(await exportJWK(publicKey)), kid: 'audit-test' }
  const token = await new SignJWT({ email: 'audit@example.test' }).setProtectedHeader({ alg: 'RS256', kid: 'audit-test' })
    .setSubject(editor).setIssuer('audit-issuer').setAudience('audit-audience').setExpirationTime('3h').sign(privateKey)

  const { Test } = require(api + '/node_modules/@nestjs/testing')
  const { ZodValidationPipe } = require(api + '/node_modules/nestjs-zod')
  const { AppModule } = require(builtApi + '/app.module.js')
  const { POSTGRES_CLIENT } = require(builtApi + '/modules/database/postgres.constants.js')
  const { UploadsService } = require(builtApi + '/modules/uploads/uploads.service.js')
  const query = async (sql, args) => {
    const result = await db.query(sql, args)
    return { ...result, rowCount: result.rows.length || result.affectedRows || 0 }
  }
  const pool = { query, end: async () => {}, connect: async () => ({ query, release() {} }) }
  const compiled = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(POSTGRES_CLIENT).useValue(pool).overrideProvider(UploadsService).useValue({}).compile()
  const nest = compiled.createNestApplication({ logger: ['error'] })
  nest.useGlobalPipes(new ZodValidationPipe())
  await nest.init()
  const dispatch = require(injectorPackage)
  function gateway(path, init = {}) {
    const headers = Object.fromEntries(new Headers(init.headers).entries())
    return dispatch(nest.getHttpAdapter().getInstance(), {
      url: path, method: init.method || 'GET', headers, payload: init.body,
    })
  }
  let failed = false
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url || String(input))
    if (url.hostname === 'isolated-jwks.test') return Response.json({ keys: [publicJwk] })
    assert.equal(url.hostname, 'isolated-cms.test')
    if (failed) throw new Error('private CMS connection details')
    const response = await gateway(url.pathname + url.search, init)
    return new Response(response.payload || null, { status: response.statusCode, headers: response.headers })
  }
  const originalListen = http.Server.prototype.listen
  http.Server.prototype.listen = function () { return this }
  let website
  try {
    const module = await import(pathToFileURL(publicSite + '/.output/server/chunks/nitro/nitro.mjs').href)
    website = Object.values(module).find(value => typeof value === 'function' && value.name === 'useNitroApp')().localCall
  } finally { http.Server.prototype.listen = originalListen }
  const auth = { authorization: 'Bearer ' + token, 'content-type': 'application/json' }
  async function write(path, data, method = 'POST', status = method === 'POST' ? 201 : 200) {
    const response = await gateway(path, { method, headers: auth, body: JSON.stringify(data) })
    assert.equal(response.statusCode, status, path + ' ' + response.payload)
    return response.json()
  }
  async function render(path, status = 200) {
    const response = await website({ url: path, headers: { accept: 'text/html' } })
    const body = String(response.body || '')
    assert.equal(response.status, status, path + ' ' + body.slice(0, 900))
    return body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '')
  }
  const includes = (body, ...strings) => strings.forEach(value => assert.ok(body.includes(value), 'Missing: ' + value))
  const excludes = (body, ...strings) => strings.forEach(value => assert.ok(!body.includes(value), 'Unexpected: ' + value))

  assert.equal((await gateway('/editorial/pages')).statusCode, 401)
  includes(await render('/blog'), 'No published articles found.')
  includes(await render('/projects'), 'No projects have been published.')
  excludes(await render('/'), 'Small games', 'Featured articles', 'Sign in')
  await render('/series/empty', 404)
  console.log('PASS F — empty data and no editorial fallback')

  const slugSuffix = require('node:crypto').randomBytes(4).toString('hex')
  const category = await write('/editorial/categories', { name: 'Hexagonal systems', slug: 'hexagonal-' + slugSuffix, description: 'A unique category', displayOrder: 3 })
  await write('/tags', { name: 'Audit Topic', description: 'An independently managed tag' })
  const series = await write('/editorial/series', { name: 'Topological practice', slug: 'topological-' + slugSuffix, description: 'Original series description', status: 'published' })
  await render('/series/' + series.slug, 404)
  const challenge = await write('/projects', { title: 'Orbital challenge', slug: 'orbital-' + slugSuffix, shortDescription: 'Original challenge summary', description: 'Challenge body', type: 'challenge', status: 'published', featured: true })
  const project = await write('/projects', { title: 'Planar orbit game', slug: 'planar-' + slugSuffix, description: 'Game body', type: 'game', status: 'published' })
  const game2 = await write('/projects', { title: 'Vector game', slug: 'vector-' + slugSuffix, description: 'Second game body', type: 'game', status: 'published' })
  const draft = await write('/projects', { title: 'Private checkpoint', slug: 'private-game-' + slugSuffix, description: 'Private game body', type: 'game' })
  const projectPath = '/projects/' + project.slug
  const challengePath = '/projects/' + challenge.slug
  const projectRedirect = await website({ url: '/projects/' + project.id, headers: { accept: 'text/html' } })
  assert.equal(projectRedirect.status, 301)
  assert.equal(projectRedirect.headers.location, projectPath)
  const anotherChallenge = await write('/projects', { title: 'Vector challenge', slug: 'vector-cup-' + slugSuffix, description: 'Another challenge', type: 'challenge', status: 'published' })
  await write('/editorial/metadata/projects/' + anotherChallenge.id, { target: 3, lifecycle: 'in-progress' }, 'PUT')
  includes(await render('/projects'), 'Orbital challenge', 'Vector challenge')
  includes(await render('/projects/' + anotherChallenge.slug), '0 / 3 completed')
  const categoryPath = '/blog/category/' + category.slug
  const seriesPath = '/series/' + series.slug
  await write('/editorial/metadata/projects/' + challenge.id, { target: 7, lifecycle: 'in-progress' }, 'PUT')
  includes(await render(challengePath), '0 / 7 completed')
  await write('/editorial/metadata/projects/' + project.id, {
    challengeId: challenge.id, challengeOrder: 20, lifecycle: 'in-development', technologies: ['Rust', 'Bevy'],
    objectives: ['Practice topology'],
    screenshots: [
      { url: 'https://example.test/snapshot-one.png', alt: 'Snapshot one', caption: 'A clear orbit' },
      { url: 'https://example.test/snapshot-two.png', alt: 'Snapshot two' },
    ],
  }, 'PUT')
  await write('/editorial/metadata/projects/' + game2.id, { challengeId: challenge.id, challengeOrder: 10, lifecycle: 'released' }, 'PUT')
  await write('/editorial/metadata/projects/' + draft.id, { challengeId: challenge.id, challengeOrder: 5, lifecycle: 'released' }, 'PUT')
  const games = await render('/projects')
  includes(games, 'Planar orbit game', 'Orbital challenge', '1 / 7 completed')
  excludes(games, 'Private checkpoint')
  const game = await render(projectPath)
  includes(game, 'Rust · Bevy', 'Practice topology', 'Snapshot one', 'Snapshot two', 'A clear orbit')
  excludes(game, 'Sign in', 'Register', 'Development journal', 'Builds')
  console.log('PASS B — generic game detail, lifecycle, project listing, optional media')
  const progress = await render(challengePath)
  includes(progress, '1 / 7 completed', 'max="100"', 'Vector game', 'Planar orbit game')
  assert.ok(progress.indexOf('Vector game') < progress.indexOf('Planar orbit game'))
  excludes(progress, 'Private checkpoint')
  await write('/editorial/metadata/projects/' + project.id, { lifecycle: 'released' }, 'PUT')
  includes(await render(challengePath), '2 / 7 completed')
  await write('/projects', { title: 'Duplicate namespace', slug: challenge.slug, description: 'Rejected duplicate', type: 'game' }, 'POST', 409)
  console.log('PASS C — arbitrary target, order, membership, status and shared slug validation')

  const article = await write('/articles', {
    title: 'Topology notes one', slug: 'first-' + slugSuffix, perex: 'A first note', content: '## First CMS note\n\nWritten in the CMS.',
    categoryId: category.id, tags: ['Audit Topic'],
  })
  const next = await write('/articles', {
    title: 'Topology notes two', slug: 'second-' + slugSuffix, perex: 'A second note', content: 'Second CMS note', categoryId: category.id,
  })
  const articlePath = '/blog/' + article.slug
  await render(articlePath, 404)
  await render(categoryPath, 404)
  excludes(await render('/feed.xml'), article.slug)
  assert.equal((await gateway('/articles/' + article.id, { headers: auth })).statusCode, 200)
  await write('/editorial/metadata/articles/' + article.id, { seriesId: series.id, seriesOrder: 7, projectIds: [project.id, challenge.id] }, 'PUT')
  await write('/editorial/metadata/articles/' + next.id, { seriesId: series.id, seriesOrder: 20 }, 'PUT')
  await write('/articles/' + article.id, { status: 'published', featured: true }, 'PUT')
  includes(await render('/blog'), 'Hexagonal systems', 'Featured article', 'Topology notes one')
  includes(await render('/blog?category=' + category.slug), 'Topology notes one')
  includes(await render('/blog?tag=audit-topic'), 'Topology notes one')
  includes(await render('/blog?search=topology'), 'Topology notes one')
  excludes(await render('/blog?search=another-term'), 'Topology notes one')
  includes(await render('/projects?type=game&search=planar'), 'Planar orbit game')
  includes(await render(categoryPath), '1 article', 'Topology notes one')
  includes(await render(articlePath), 'First CMS note', 'Audit Topic', 'Planar orbit game', 'Orbital challenge')
  includes(await render('/feed.xml'), article.slug, 'A first note')
  includes(await render('/sitemap.xml'), article.slug, category.slug, challenge.slug)
  console.log('PASS A — arbitrary category, filter, route, counts; draft and authenticated access')
  includes(await render(seriesPath), '1 article')
  excludes(await render(seriesPath), 'Topology notes two')
  await write('/articles/' + next.id, { status: 'published' }, 'PUT')
  const seriesPage = await render(seriesPath)
  includes(seriesPage, '2 articles', 'Topology notes two')
  assert.ok(seriesPage.indexOf('Topology notes one') < seriesPage.indexOf('Topology notes two'))
  includes(await render(articlePath), 'Next · Topology notes two')
  includes(await render('/blog/' + next.slug), 'Previous · Topology notes one')
  console.log('PASS D — series discovery, counts, order and previous/next')

  const home = await write('/editorial/pages', { slug: 'home', title: 'First home heading', status: 'published' })
  const about = await write('/editorial/pages', { slug: 'about', title: 'First About heading', status: 'published' })
  await write('/editorial/settings', { name: 'Audit Studio', tagline: 'Audit tagline', links: [{ label: 'Craft links', url: 'https://old.example.test' }] })
  includes(await render('/'), 'First home heading', 'Orbital challenge', 'old.example.test')
  await write('/editorial/pages/' + home.id, { slug: 'home', title: 'Updated home heading', status: 'published', seo: { title: 'Mutable SEO title' } }, 'PUT')
  await write('/editorial/pages/' + about.id, { slug: 'about', title: 'Updated About heading', status: 'published' }, 'PUT')
  await write('/editorial/settings', { name: 'Updated Studio', links: [{ label: 'Craft links', url: 'https://new.example.test' }], footerTitle: 'Updated footer', contactEmail: 'updated@example.test' })
  await write('/projects/' + challenge.id, { featured: false }, 'PUT')
  await write('/projects/' + project.id, { title: 'Revised Planar Orbit', featured: true }, 'PUT')
  await write('/projects/' + game2.id, { featured: true }, 'PUT')
  await write('/articles/' + article.id, { title: 'Updated topology notes' }, 'PUT')
  await write('/editorial/categories/' + category.id, { name: 'Updated category', slug: category.slug, description: category.description }, 'PUT')
  await write('/editorial/series/' + series.id, { name: series.name, slug: series.slug, description: 'Updated series description', status: 'published' }, 'PUT')
  await write('/editorial/metadata/projects/' + challenge.id, { target: 1 }, 'PUT')
  const updatedHome = await render('/')
  includes(updatedHome, 'Updated home heading', 'Mutable SEO title', 'Updated Studio', 'Updated footer', 'new.example.test')
  excludes(updatedHome, 'First home heading', 'old.example.test', 'Original challenge summary')
  includes(await render('/about'), 'Updated About heading')
  includes(await render('/contact'), 'updated@example.test')
  includes(await render(projectPath), 'Revised Planar Orbit')
  includes(await render(articlePath), 'Updated topology notes', 'Updated category')
  includes(await render('/feed.xml'), 'Updated topology notes')
  includes(await render(seriesPath), 'Updated series description')
  includes(await render(challengePath), '2 / 1 completed', 'value="100"')
  console.log('PASS E — copy, branding, social, contact, SEO, featured content and challenge edits')

  // Guest commenting is gone on both sides. Guest comments written before stay visible.
  const guestPath = '/api/editorial-comments/articles/' + article.id
  const guestBody = JSON.stringify({ name: 'Guest Reader', email: 'private-guest@example.test', comment: 'Guest submitted text' })
  const oldSiteRoute = await website({
    url: guestPath, method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: guestBody,
  })
  assert.ok([404, 405].includes(oldSiteRoute.status), 'The website guest route still answers: ' + oldSiteRoute.status)
  const oldGatewayRoute = await gateway('/comments/guest/articles/' + article.id, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: guestBody,
  })
  assert.equal(oldGatewayRoute.statusCode, 404)
  assert.equal((await db.query('SELECT count(*)::int AS n FROM comments')).rows[0].n, 0)
  // A comment from before the removal, as the guest route stored it; one approved, one still held.
  await db.query(
    "INSERT INTO comments (content, guest_name, guest_email, article_id, status) VALUES ('Guest submitted text', 'Guest Reader', 'private-guest@example.test', $1, 'approved'), ('Held guest text', 'Held Guest', 'private-guest@example.test', $1, 'pending')",
    [article.id],
  )
  const withGuest = await website({ url: articlePath, headers: { accept: 'text/html' } })
  const guestPage = await render(articlePath)
  includes(guestPage, 'Comments', 'Guest Reader', 'Guest submitted text')
  excludes(guestPage, 'Held guest text', 'Held Guest', '<form', '<textarea', 'type="email"', 'Your email stays private')
  assert.ok(!/<label[^>]*>\s*(?:Email|Name)\b/.test(guestPage), 'The rendered page still holds a guest form field')
  // The email is nowhere in the response, the data sent for hydration included.
  excludes(String(withGuest.body), 'private-guest@example.test', 'guest_email', 'guestEmail')
  // The page and the list are the same for a signed-in reader: reader cookies change nothing.
  const readerCookies = { cookie: 'blich_access=READER-ACCESS-TOKEN; blich_refresh=READER-REFRESH-TOKEN' }
  const asReader = await website({ url: articlePath, headers: { accept: 'text/html', ...readerCookies } })
  assert.equal(String(asReader.body), String(withGuest.body), 'The article page differs for a signed-in reader')
  const listedAsReader = await website({ url: guestPath, headers: readerCookies })
  const listed = await website({ url: guestPath })
  assert.equal(listed.status, 200)
  includes(String(listed.body), 'Guest Reader', 'Guest submitted text')
  excludes(String(listed.body), 'private-guest@example.test', 'Held guest text', '@')
  assert.equal(String(listedAsReader.body), String(listed.body), 'The comment list differs for a signed-in reader')
  console.log('PASS guest comments — both guest routes are gone, an approved guest comment is shown by name without its email, no guest form, same page with reader cookies')

  await write('/editorial/builds', { projectId: project.id, platform: 'web', version: '1.0', status: 'published', playableUrl: 'https://example.test/play' })
  await write('/editorial/builds', { projectId: project.id, platform: 'linux', version: '1.1', status: 'published', downloadUrl: 'https://example.test/download' })
  await write('/editorial/builds', { projectId: project.id, platform: 'macos', version: 'secret-2', status: 'draft' })
  includes(await render(projectPath), '1.0 · web', '1.1 · linux', 'https://example.test/play')
  excludes(await render(projectPath), 'secret-2')
  includes(await render(challengePath), 'Updated topology notes')
  const challengeHtml = await render(challengePath)
  assert.equal((challengeHtml.match(new RegExp('href="/blog/' + article.slug, 'g')) || []).length, 1)
  await write('/editorial/metadata/articles/' + next.id, { projectIds: [project.id] }, 'PUT')
  includes(await render(challengePath), 'Topology notes two')
  console.log('PASS I — variable builds, screenshots, article relationships, empty and over-target challenges')

  await write('/articles/' + article.id, { status: 'draft' }, 'PUT')
  await render(articlePath, 404)
  excludes(await render('/blog'), 'Updated topology notes')
  excludes(await render(challengePath), 'Updated topology notes')
  excludes(await render(projectPath), 'Updated topology notes')
  excludes(await render('/feed.xml'), article.slug)
  excludes(await render('/sitemap.xml'), article.slug)
  await write('/projects/' + game2.id, { status: 'draft' }, 'PUT')
  await render('/projects/' + game2.slug, 404)
  excludes(await render('/projects'), 'Vector game')
  includes(await render(challengePath), '1 / 1 completed')
  await write('/editorial/series/' + series.id, { name: series.name, slug: series.slug, description: series.description, status: 'draft' }, 'PUT')
  await render(seriesPath, 404)
  await write('/projects/' + challenge.id, { status: 'draft' }, 'PUT')
  await render(challengePath, 404)
  excludes(await render('/sitemap.xml'), challenge.slug, series.slug, game2.slug)
  console.log('PASS H — removal from detail, lists, related content, progress, RSS and sitemap')

  failed = true
  const unavailable = await render('/', 503)
  includes(unavailable, 'Content is temporarily unavailable')
  excludes(unavailable, 'Updated home heading', 'private CMS connection details', 'Small games')
  const rssFailure = await website({ url: '/feed.xml', headers: { accept: 'application/json' } })
  assert.equal(rssFailure.status, 503)
  console.log('PASS G — CMS outage produces technical error with no fallback')
  const importSql = (await readFile(api + '/database/editorial-import/studio.sql', 'utf8'))
  assert.ok(importSql.includes('ROLLBACK;'))
  const importBody = importSql.split('BEGIN;')[1].split('\\if :dry_run')[0]
    .replace(/^\\if .*$/gm, '').replace(/^\\endif$/gm, '')
    .replaceAll(":'editor_id'::uuid", "'" + editor + "'::uuid")
  await db.exec('BEGIN;' + importBody + 'ROLLBACK;')
  assert.equal((await db.query("SELECT COUNT(*)::int count FROM categories WHERE slug = 'engineering'")).rows[0].count, 0)
  await db.exec('BEGIN;' + importBody + 'COMMIT;')
  await db.exec('BEGIN;' + importBody + 'COMMIT;')
  assert.equal((await db.query("SELECT COUNT(*)::int count FROM categories WHERE slug = 'engineering'")).rows[0].count, 1)
  assert.equal((await db.query("SELECT status FROM projects WHERE slug = 'pong'")).rows[0].status, 'draft')
  console.log('PASS migration — dry run, idempotency, migrated studio content, no new game publication')
  await nest.close()
  await db.close()
}
run().catch(error => { console.error(error); process.exitCode = 1 })
