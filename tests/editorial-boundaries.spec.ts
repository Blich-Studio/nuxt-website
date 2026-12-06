import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function files(path: string): string[] {
  return readdirSync(path, { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? files(join(path, entry.name)) : join(path, entry.name))
}

const runtime = [...files('app'), ...files('server'), 'nuxt.config.ts']
  .filter(path => /\.(ts|vue|js|mjs)$/.test(path))

describe('production editorial boundaries', () => {
  it('keeps test, migration and local editorial content sources outside runtime imports', () => {
    const sourceImport = /(?:from\s+|import\s*(?:\(\s*)?|require\s*\(\s*)['"][^'"]*(?:(?:^|[/.])(?:fixtures?|migrations?|editorial-import|seeds?|mocks?|tests?)(?:[/.-]|$)|\.(?:mdx?|ya?ml|json)(?:\?|$))[^'"]*['"]/i
    for (const path of runtime) expect(readFileSync(path, 'utf8'), path).not.toMatch(sourceImport)
  })

  it('uses parameterized detail routes and keeps public account routes absent', () => {
    const details = files('app/pages').filter(path => /^app\/pages\/(projects|blog|series)\/.+\.vue$/.test(path))
    for (const path of details) expect(path).toMatch(/\/(?:index|\[[^\]]+\])\.vue$/)
    expect(files('server/api').some(path => /\/(?:auth|_proxy)\//.test(path))).toBe(false)
  })

  it('allows the reader session and the reader comment writes as the only account routes, and no catch-all route', () => {
    const routes = files('server/api')
    const account = routes.filter(path => /\/(?:auth|account|accounts|login|logout|session|sessions|reader|readers|user|users|me)(?:[/.]|$)/i.test(path.slice('server/api'.length)))
    expect(account.sort()).toEqual([
      'server/api/reader/comments/[id].delete.ts',
      'server/api/reader/comments/[id].patch.ts',
      'server/api/reader/comments/[section]/[id].post.ts',
      'server/api/reader/session.delete.ts',
      'server/api/reader/session.get.ts',
      'server/api/reader/session.post.ts',
    ])
    expect(routes.some(path => path.includes('[...'))).toBe(false)
  })

  it('touches the reader session only under server/api/reader and in its two helpers', () => {
    const helpers = ['server/utils/reader-gateway.ts', 'server/utils/reader-session.ts']
    const session = /readerGateway|heldReaderTokens|callAsReader|renewReaderSession|writeCookies|sessionCookies|clearedCookies|getCookie|parseCookies|setCookie|blich_(?:access|refresh)|authorization/i
    for (const path of runtime) {
      if (path.startsWith('server/api/reader/') || helpers.includes(path)) continue
      expect(readFileSync(path, 'utf8'), path).not.toMatch(session)
    }
    // Every route that does is a named one: the session, and the comment writes.
    const callers = runtime.filter(path => !helpers.includes(path) && /readerGateway[<(]/.test(readFileSync(path, 'utf8')))
    expect(callers.sort()).toEqual([
      'server/api/reader/comments/[id].delete.ts',
      'server/api/reader/comments/[id].patch.ts',
      'server/api/reader/comments/[section]/[id].post.ts',
      'server/api/reader/session.get.ts',
    ])
  })

  it('writes comments through the three reader routes only, and offers no guest form', () => {
    const writers = runtime.filter(path => /method:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i.test(readFileSync(path, 'utf8')))
    expect(writers.sort()).toEqual([
      'app/components/CommentComposer.vue',
      'app/components/CommentOwnActions.vue',
      'app/composables/useReader.ts',
      'server/api/reader/comments/[id].delete.ts',
      'server/api/reader/comments/[id].patch.ts',
      'server/api/reader/comments/[section]/[id].post.ts',
    ])
    // Each write goes to one gateway route, and none of them names an author or a status.
    for (const [file, method] of [['[id].patch.ts', 'PATCH'], ['[id].delete.ts', 'DELETE']] as const) {
      const source = readFileSync('server/api/reader/comments/' + file, 'utf8')
      expect(source, file).toContain("readerGateway<unknown>(event, 'reader-comments/' + id.toLowerCase(), { method: '" + method + "'")
      expect(source, file).toMatch(/requireSameOrigin\(event\)/)
      expect(source.replace(/^\/\/.*$/gm, ''), file).not.toMatch(/status['"]?\s*:|readerId|userId/)
    }
    expect(files('server/api/editorial-comments')).toEqual(['server/api/editorial-comments/[section]/[id].get.ts'])
    expect(readFileSync('server/utils/editorial-gateway.ts', 'utf8')).not.toMatch(/\bbody\b|\bmethod\b/)
    for (const path of runtime) {
      expect(readFileSync(path, 'utf8'), path).not.toMatch(/comments\/guest|GuestComments|guest_email/)
    }
  })

  it('keeps the Firebase SDK behind one dynamically imported file', () => {
    const importers = runtime.filter(path => /from\s+['"]firebase(?:\/[^'"]*)?['"]/.test(readFileSync(path, 'utf8')))
    expect(importers).toEqual(['app/utils/firebase-reader-sign-in.ts'])
    const loader = /['"]~\/utils\/firebase-reader-sign-in['"]/
    for (const path of runtime) {
      const source = readFileSync(path, 'utf8')
      if (!loader.test(source)) continue
      const withoutTypes = source.replace(/import\s+type\s[^\n]*\n/g, '').replace(/typeof\s+import\([^)]*\)/g, '')
      expect(withoutTypes, path).not.toMatch(/import\s+[^(\n]*from\s+['"]~\/utils\/firebase-reader-sign-in['"]/)
      expect(withoutTypes, path).toMatch(/import\(\s*['"]~\/utils\/firebase-reader-sign-in['"]\s*\)/)
    }
    expect(runtime.some(path => /firebase-admin/.test(readFileSync(path, 'utf8')))).toBe(false)
  })
})
