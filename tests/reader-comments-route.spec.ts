import { existsSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { startSite, type GatewayAnswer, type GatewayCall } from './support/site-harness'

// The comment writes on the site: POST /api/reader/comments/:section/:id, and
// PATCH and DELETE /api/reader/comments/:id for the reader's own comments.
// The real route handlers run against a gateway the test controls.

const ARTICLE = '7f0c1c1e-4b56-4a6e-9d70-0d1f3a0f6f11'
const PARENT = '8f0c1c1e-4b56-4a6e-9d70-0d1f3a0f6f22'
const PATH = '/api/reader/comments/articles/' + ARTICLE
const SIGNED_IN = 'blich_access=access-1; blich_refresh=refresh-1'
const reader = { id: '9f0c1c1e-4b56-4a6e-9d70-0d1f3a0f6f33', displayName: 'Ada Reader', avatarUrl: null, isStaff: false }
// What the gateway answers: more than the page needs, and things it must not get.
const stored = {
  id: 'aaaaaaaa-4b56-4a6e-9d70-0d1f3a0f6f44',
  content: 'First words',
  status: 'approved',
  parentId: null,
  user: { ...reader, email: 'leak@example.com' },
}
const refusal = (status: number, code: string): GatewayAnswer =>
  ({ status, data: { code, message: 'gateway words', statusCode: status }, headers: status === 429 ? { 'retry-after': '37' } : {} })
const CLEARED = [
  expect.stringMatching(/^blich_access=; Path=\/; HttpOnly; SameSite=Lax; Max-Age=0;/),
  expect.stringMatching(/^blich_refresh=; Path=\/; HttpOnly; SameSite=Lax; Max-Age=0;/),
]

describe('reader comment route', () => {
  let site: Awaited<ReturnType<typeof startSite>> | undefined
  afterEach(async () => {
    await site?.close()
    site = undefined
  })
  const routes = [
    { method: 'post' as const, path: '/api/reader/comments/:section/:id', module: '../../server/api/reader/comments/[section]/[id].post.ts' },
    { method: 'patch' as const, path: '/api/reader/comments/:id', module: '../../server/api/reader/comments/[id].patch.ts' },
    { method: 'delete' as const, path: '/api/reader/comments/:id', module: '../../server/api/reader/comments/[id].delete.ts' },
    { method: 'get' as const, path: '/api/editorial-comments/:section/:id', module: '../../server/api/editorial-comments/[section]/[id].get.ts' },
  ]
  const start = async (gateway: (call: GatewayCall) => GatewayAnswer | Promise<GatewayAnswer>) => {
    site = await startSite(routes, gateway)
    return site
  }
  const send = (body: unknown, options: { origin?: string | null; cookie?: string | null; path?: string } = {}) => {
    const origin = options.origin === undefined ? site!.origin : options.origin
    const cookie = options.cookie === undefined ? SIGNED_IN : options.cookie
    return site!.request(options.path ?? PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  }
  const error = async (response: Response) => {
    const text = await response.text()
    expect(text).not.toContain('gateway words')
    return { status: response.status, code: (JSON.parse(text) as { data?: { code?: string } }).data?.code }
  }

  it('forwards a comment as the reader and answers with the new id only', async () => {
    const { calls } = await start(() => ({ status: 201, data: stored }))
    const response = await send({ content: '  First words  ' })

    expect(response.status).toBe(201)
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ id: stored.id, parentId: null })
    expect(text).not.toMatch(/leak@example\.com|access-1|refresh-1/)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.getSetCookie()).toEqual([])
    expect(calls.map(call => [call.method, call.path, call.body, call.headers.authorization])).toEqual([
      ['POST', 'reader-comments', { content: 'First words', articleId: ARTICLE }, 'Bearer access-1'],
    ])
    // The gateway gets the token as a header and nothing else of the browser's request.
    expect(Object.keys(calls[0]!.headers)).toEqual(['authorization'])
    expect(JSON.stringify(calls[0])).not.toMatch(/blich_|cookie|refresh-1/i)
  })

  it('forwards a reply with its parent, and a project by its own field', async () => {
    const { calls } = await start(() => ({ status: 201, data: { ...stored, parentId: PARENT } }))
    const response = await send({ content: 'A reply', parentId: PARENT }, { path: '/api/reader/comments/projects/' + ARTICLE })
    expect(await response.json()).toEqual({ id: stored.id, parentId: PARENT })
    expect(calls[0]!.body).toEqual({ content: 'A reply', projectId: ARTICLE, parentId: PARENT })
  })

  it.each([
    ['no Origin', null],
    ['another site', 'https://evil.example'],
    ['a look-alike host', 'https://blichstudio.com.evil.example'],
  ])('refuses a post with %s before the gateway is called', async (_label, origin) => {
    const { calls } = await start(() => ({ status: 201, data: stored }))
    const response = await send({ content: 'Cross-site' }, { origin })
    expect(response.status).toBe(403)
    expect(response.headers.getSetCookie()).toEqual([])
    expect(calls).toHaveLength(0)
  })

  it.each([
    ['an unknown section', '/api/reader/comments/pages/' + ARTICLE],
    ['an id that is not a uuid', '/api/reader/comments/articles/not-a-uuid'],
    ['a path inside the id', '/api/reader/comments/articles/' + encodeURIComponent('../reader-auth/me')],
  ])('answers 404 for %s without calling the gateway', async (_label, path) => {
    const { calls } = await start(() => ({ status: 201, data: stored }))
    expect((await send({ content: 'Nope' }, { path })).status).toBe(404)
    expect(calls).toHaveLength(0)
  })

  it.each([
    ['empty text', { content: '' }],
    ['only spaces', { content: '   \n ' }],
    ['over 3000 characters', { content: 'x'.repeat(3001) }],
    ['no text', {}],
    ['text that is not a string', { content: 42 }],
    ['a parent that is not a uuid', { content: 'Reply', parentId: 'comments/guest' }],
    ['a chosen target', { content: 'Elsewhere', articleId: PARENT }],
    ['guest fields', { content: 'As a guest', name: 'Guest', email: 'guest@example.test' }],
    ['a chosen author', { content: 'As someone', readerId: reader.id }],
    ['a list', [{ content: 'x' }]],
    ['something that is not JSON', 'not json'],
  ])('answers 400 for %s without calling the gateway', async (_label, body) => {
    const { calls } = await start(() => ({ status: 201, data: stored }))
    expect(await error(await send(body))).toEqual({ status: 400, code: 'COMMENT_INVALID' })
    expect(calls).toHaveLength(0)
  })

  it('accepts exactly 3000 characters after trimming', async () => {
    const { calls } = await start(() => ({ status: 201, data: stored }))
    expect((await send({ content: ' ' + 'x'.repeat(3000) + ' ' })).status).toBe(201)
    expect((calls[0]!.body!.content as string).length).toBe(3000)
  })

  it('renews the session once when the access token is refused, then posts and sets the rotated cookies', async () => {
    const { calls } = await start(call => {
      if (call.path === 'reader-auth/refresh') return { data: { access_token: 'access-2', refresh_token: 'refresh-2', reader } }
      return call.headers.authorization === 'Bearer access-2' ? { status: 201, data: stored } : refusal(401, 'READER_AUTH_REQUIRED')
    })
    const response = await send({ content: 'After renewal' })

    expect(response.status).toBe(201)
    expect(calls.map(call => call.path)).toEqual(['reader-comments', 'reader-auth/refresh', 'reader-comments'])
    expect(calls[1]!.body).toEqual({ refreshToken: 'refresh-1' })
    expect(response.headers.getSetCookie()).toEqual([
      'blich_access=access-2; Path=/; HttpOnly; SameSite=Lax; Max-Age=900',
      'blich_refresh=refresh-2; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000',
    ])
  })

  it('posts with only the refresh cookie left, renewing first', async () => {
    const { calls } = await start(call =>
      call.path === 'reader-auth/refresh'
        ? { data: { access_token: 'access-2', refresh_token: 'refresh-2', reader } }
        : { status: 201, data: stored })
    expect((await send({ content: 'Late' }, { cookie: 'blich_refresh=refresh-1' })).status).toBe(201)
    expect(calls.map(call => call.path)).toEqual(['reader-auth/refresh', 'reader-comments'])
  })

  it('answers READER_SIGNED_OUT with no cookies at all, without calling the gateway', async () => {
    const { calls } = await start(() => ({ status: 201, data: stored }))
    const response = await send({ content: 'Signed out' }, { cookie: null })
    expect(response.headers.getSetCookie()).toEqual(CLEARED)
    expect(await error(response)).toEqual({ status: 401, code: 'READER_SIGNED_OUT' })
    expect(calls).toHaveLength(0)
  })

  it('answers READER_SIGNED_OUT and clears the cookies when the session is dead', async () => {
    const { calls } = await start(call =>
      refusal(401, call.path === 'reader-auth/refresh' ? 'READER_SESSION_INVALID' : 'READER_AUTH_REQUIRED'))
    const response = await send({ content: 'Session ended while writing' })
    expect(response.headers.getSetCookie()).toEqual(CLEARED)
    expect(await error(response)).toEqual({ status: 401, code: 'READER_SIGNED_OUT' })
    expect(calls.map(call => call.path)).toEqual(['reader-comments', 'reader-auth/refresh'])
  })

  it.each([
    [429, 'READER_COMMENT_RATE_LIMITED'],
    [404, 'COMMENT_TARGET_NOT_FOUND'],
    [400, 'COMMENT_PARENT_INVALID'],
  ])('passes a gateway refusal %s %s through by code, keeping the cookies and the gateway words to itself', async (status, code) => {
    await start(() => refusal(status, code))
    const response = await send({ content: 'Refused' })
    expect(response.headers.getSetCookie()).toEqual([])
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await error(response)).toEqual({ status, code })
  })

  it.each([
    ['the gateway fails', (): GatewayAnswer => ({ status: 500, data: { message: 'gateway words' } }), 500, undefined],
    ['the gateway cannot be reached', (): GatewayAnswer => new Error('gateway words'), 503, undefined],
  ])('stores nothing and keeps the cookies when %s', async (_label, gateway, status, code) => {
    await start(gateway)
    const response = await send({ content: 'Lost' })
    expect(response.headers.getSetCookie()).toEqual([])
    expect(await error(response)).toEqual({ status, code })
  })

  it('keeps the cookies when the renewal itself fails for a platform reason', async () => {
    const { calls } = await start(call =>
      call.path === 'reader-auth/refresh' ? { status: 503 } : refusal(401, 'READER_AUTH_REQUIRED'))
    const response = await send({ content: 'Renewal down' })
    expect(response.headers.getSetCookie()).toEqual([])
    expect(await error(response)).toEqual({ status: 503, code: 'READER_SESSION_UNAVAILABLE' })
    expect(calls.filter(call => call.path === 'reader-comments')).toHaveLength(1)
  })

  it('has no guest route any more: the old address only reads', async () => {
    expect(existsSync('server/api/editorial-comments/[section]/[id].post.ts')).toBe(false)
    const { calls, origin } = await start(() => ({ data: { data: [], meta: { totalPages: 0 } } }))
    const response = await site!.request('/api/editorial-comments/articles/' + ARTICLE, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ name: 'Guest Reader', email: 'guest@example.test', comment: 'Guest text' }),
    })
    expect([404, 405]).toContain(response.status)
    expect(calls).toHaveLength(0)
  })

  describe('a reader changes their own comment', () => {
    const OWN = '/api/reader/comments/' + stored.id
    const GATEWAY_PATH = 'reader-comments/' + stored.id
    const change = (method: 'PATCH' | 'DELETE', body?: unknown, options: { origin?: string | null; cookie?: string | null; path?: string } = {}) => {
      const origin = options.origin === undefined ? site!.origin : options.origin
      const cookie = options.cookie === undefined ? SIGNED_IN : options.cookie
      return site!.request(options.path ?? OWN, {
        method,
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}) },
        ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      })
    }
    const edit = (body: unknown, options?: Parameters<typeof change>[2]) => change('PATCH', body, options)
    const remove = (options?: Parameters<typeof change>[2]) => change('DELETE', undefined, options)
    const both = [
      ['an edit', () => edit({ content: 'Edited' })],
      ['a delete', () => remove()],
    ] as const

    it('forwards an edit as the reader, the text only, and answers with the id only', async () => {
      const { calls } = await start(() => ({ status: 200, data: { ...stored, content: 'Edited words' } }))
      const response = await edit({ content: '  Edited words  ' })

      expect(response.status).toBe(200)
      const text = await response.text()
      expect(JSON.parse(text)).toEqual({ id: stored.id })
      expect(text).not.toMatch(/leak@example\.com|access-1|refresh-1/)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.getSetCookie()).toEqual([])
      expect(calls.map(call => [call.method, call.path, call.body, call.headers.authorization])).toEqual([
        ['PATCH', GATEWAY_PATH, { content: 'Edited words' }, 'Bearer access-1'],
      ])
      expect(Object.keys(calls[0]!.headers)).toEqual(['authorization'])
      expect(JSON.stringify(calls[0])).not.toMatch(/blich_|cookie|refresh-1/i)
    })

    it('forwards a delete as the reader, with no body, and answers 204 with nothing', async () => {
      const { calls } = await start(() => ({ status: 204 }))
      const response = await remove()

      expect(response.status).toBe(204)
      expect(await response.text()).toBe('')
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.getSetCookie()).toEqual([])
      expect(calls.map(call => [call.method, call.path, call.body, call.headers.authorization])).toEqual([
        ['DELETE', GATEWAY_PATH, undefined, 'Bearer access-1'],
      ])
      expect(Object.keys(calls[0]!.headers)).toEqual(['authorization'])
    })

    it.each([
      ['no Origin', null],
      ['another site', 'https://evil.example'],
      ['a look-alike host', 'https://blichstudio.com.evil.example'],
    ])('refuses an edit and a delete with %s before the gateway is called', async (_label, origin) => {
      const { calls } = await start(() => ({ status: 204 }))
      for (const response of [await edit({ content: 'Cross-site' }, { origin }), await remove({ origin })]) {
        expect(response.status).toBe(403)
        expect(response.headers.getSetCookie()).toEqual([])
      }
      expect(calls).toHaveLength(0)
    })

    it.each([
      ['an id that is not a uuid', '/api/reader/comments/not-a-uuid'],
      ['a path inside the id', '/api/reader/comments/' + encodeURIComponent('../reader-auth/sign-out')],
    ])('answers 404 for %s without calling the gateway', async (_label, path) => {
      const { calls } = await start(() => ({ status: 204 }))
      expect((await edit({ content: 'Nope' }, { path })).status).toBe(404)
      expect((await remove({ path })).status).toBe(404)
      expect(calls).toHaveLength(0)
    })

    it.each([
      ['empty text', { content: '' }],
      ['only spaces', { content: '   \n ' }],
      ['over 3000 characters', { content: 'x'.repeat(3001) }],
      ['no text', {}],
      ['text that is not a string', { content: 42 }],
      ['a status', { content: 'Edited', status: 'approved' }],
      ['a status alone', { status: 'spam' }],
      ['a chosen author', { content: 'Edited', readerId: reader.id }],
      ['a parent', { content: 'Edited', parentId: PARENT }],
      ['a list', [{ content: 'x' }]],
      ['something that is not JSON', 'not json'],
    ])('answers 400 for an edit with %s without calling the gateway', async (_label, body) => {
      const { calls } = await start(() => ({ status: 200, data: stored }))
      expect(await error(await edit(body))).toEqual({ status: 400, code: 'COMMENT_INVALID' })
      expect(calls).toHaveLength(0)
    })

    it('accepts an edit of exactly 3000 characters after trimming', async () => {
      const { calls } = await start(() => ({ status: 200, data: stored }))
      expect((await edit({ content: ' ' + 'x'.repeat(3000) + ' ' })).status).toBe(200)
      expect((calls[0]!.body!.content as string).length).toBe(3000)
    })

    it.each(both)('renews the session once for %s, then does it and sets the rotated cookies', async (_label, send) => {
      const { calls } = await start(call => {
        if (call.path === 'reader-auth/refresh') return { data: { access_token: 'access-2', refresh_token: 'refresh-2', reader } }
        if (call.headers.authorization !== 'Bearer access-2') return refusal(401, 'READER_AUTH_REQUIRED')
        return call.method === 'DELETE' ? { status: 204 } : { status: 200, data: stored }
      })
      const response = await send()

      expect([200, 204]).toContain(response.status)
      expect(calls.map(call => call.path)).toEqual([GATEWAY_PATH, 'reader-auth/refresh', GATEWAY_PATH])
      expect(response.headers.getSetCookie()).toEqual([
        'blich_access=access-2; Path=/; HttpOnly; SameSite=Lax; Max-Age=900',
        'blich_refresh=refresh-2; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000',
      ])
    })

    it.each(both)('answers READER_SIGNED_OUT for %s and clears the cookies when the session is dead', async (_label, send) => {
      const { calls } = await start(call =>
        refusal(401, call.path === 'reader-auth/refresh' ? 'READER_SESSION_INVALID' : 'READER_AUTH_REQUIRED'))
      const response = await send()
      expect(response.headers.getSetCookie()).toEqual(CLEARED)
      expect(await error(response)).toEqual({ status: 401, code: 'READER_SIGNED_OUT' })
      expect(calls.map(call => call.path)).toEqual([GATEWAY_PATH, 'reader-auth/refresh'])
    })

    it('answers READER_SIGNED_OUT with no cookies at all, without calling the gateway', async () => {
      const { calls } = await start(() => ({ status: 204 }))
      for (const response of [await edit({ content: 'Signed out' }, { cookie: null }), await remove({ cookie: null })]) {
        expect(response.headers.getSetCookie()).toEqual(CLEARED)
        expect(await error(response)).toEqual({ status: 401, code: 'READER_SIGNED_OUT' })
      }
      expect(calls).toHaveLength(0)
    })

    it.each([
      [404, 'COMMENT_NOT_FOUND'],
      [429, 'READER_COMMENT_RATE_LIMITED'],
      [400, 'VALIDATION_ERROR'],
    ])('passes a gateway refusal %s %s through by code only, for an edit and a delete', async (status, code) => {
      await start(() => refusal(status, code))
      for (const response of [await edit({ content: 'Refused' }), await remove()]) {
        expect(response.headers.getSetCookie()).toEqual([])
        expect(response.headers.get('cache-control')).toBe('no-store')
        expect(await error(response)).toEqual({ status, code })
      }
    })

    it.each([
      ['the gateway fails', (): GatewayAnswer => ({ status: 500, data: { message: 'gateway words' } }), 500],
      ['the gateway cannot be reached', (): GatewayAnswer => new Error('gateway words'), 503],
    ])('changes nothing and keeps the cookies when %s', async (_label, gateway, status) => {
      await start(gateway)
      for (const response of [await edit({ content: 'Lost' }), await remove()]) {
        expect(response.headers.getSetCookie()).toEqual([])
        expect(await error(response)).toEqual({ status, code: undefined })
      }
    })
  })
})
