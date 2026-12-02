import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  callAsReader,
  clearedCookies,
  createRenewer,
  isSameOrigin,
  readRenewal,
  sessionCookies,
  toReader,
  type GatewayReply,
  type RenewResult,
} from '../server/utils/reader-session'
import { startSite, type GatewayAnswer, type GatewayCall } from './support/site-harness'

const reader = { id: '7f0c1c1e-4b56-4a6e-9d70-0d1f3a0f6f11', displayName: 'Ada Reader', avatarUrl: 'https://img.example/ada.png', isStaff: false }
const renewed = (refreshToken: string | null = 'refresh-2'): RenewResult =>
  ({ status: 'renewed', tokens: { accessToken: 'access-2', refreshToken, reader } })
const ok = (data: unknown = { fine: true }): GatewayReply => ({ status: 200, data })
const refused = (status: number, code?: string): GatewayReply => ({ status, data: code ? { code, message: 'gateway words', statusCode: status } : undefined })

describe('reader session cookies', () => {
  it('sets both cookies HttpOnly, SameSite=Lax, Path=/, with the agreed lifetimes', () => {
    expect(sessionCookies({ accessToken: 'a', refreshToken: 'r' }, true)).toEqual([
      'blich_access=a; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=900',
      'blich_refresh=r; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000',
    ])
  })

  it('omits Secure on localhost and sets only the access cookie after a lost rotation race', () => {
    expect(sessionCookies({ accessToken: 'a', refreshToken: null }, false))
      .toEqual(['blich_access=a; Path=/; HttpOnly; SameSite=Lax; Max-Age=900'])
  })

  it('clears both cookies', () => {
    const cleared = clearedCookies(true)
    expect(cleared).toHaveLength(2)
    for (const cookie of cleared) expect(cookie).toMatch(/^blich_(access|refresh)=; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=0;/)
  })
})

describe('same-origin check', () => {
  it.each([
    ['https://blichstudio.com', 'blichstudio.com', true],
    ['http://localhost:3002', 'localhost:3002', true],
    ['https://www.blichstudio.com', 'internal-host.run.app', false],
    [undefined, 'blichstudio.com', false],
    ['https://evil.example', 'blichstudio.com', false],
    ['https://blichstudio.com.evil.example', 'blichstudio.com', false],
    ['null', 'blichstudio.com', false],
    ['https://blichstudio.com', undefined, false],
  ])('origin %s against host %s is %s', (origin, host, expected) => {
    expect(isSameOrigin(origin, host)).toBe(expected)
  })

  it('also accepts the configured site origin, for a host header rewritten on the way in', () => {
    expect(isSameOrigin('https://blichstudio.com', 'internal-host.run.app', 'https://blichstudio.com')).toBe(true)
    expect(isSameOrigin('https://evil.example', 'internal-host.run.app', 'https://blichstudio.com')).toBe(false)
  })
})

describe('what a response may carry about a reader', () => {
  it('copies only the four reader fields', () => {
    expect(toReader({ ...reader, email: 'ada@example.com', firebase_uid: 'uid', staff_user_id: 'x' })).toEqual(reader)
    expect(toReader({ id: 'x' })).toBeNull()
    expect(toReader(null)).toBeNull()
  })
})

describe('reading a renewal', () => {
  it('signs out only when the gateway says the session is gone', () => {
    const log = vi.fn()
    expect(readRenewal(refused(401, 'READER_SESSION_INVALID'), log)).toEqual({ status: 'signed-out' })
    expect(log).not.toHaveBeenCalled()
  })

  it.each([500, 502, 503, 429])('keeps the session and logs reader_session_refresh_failed on %s', status => {
    const log = vi.fn()
    expect(readRenewal(refused(status), log)).toEqual({ status: 'unavailable' })
    expect(log).toHaveBeenCalledWith(`reader_session_refresh_failed status=${status}`)
  })

  it('treats a 200 without usable tokens as a platform failure, not a sign-out', () => {
    const log = vi.fn()
    expect(readRenewal(ok({ nonsense: true }), log)).toEqual({ status: 'unavailable' })
    expect(log).toHaveBeenCalledOnce()
  })

  it('accepts a null refresh token as "keep the cookie you have"', () => {
    const result = readRenewal(ok({ access_token: 'a', refresh_token: null, reader }))
    expect(result).toEqual({ status: 'renewed', tokens: { accessToken: 'a', refreshToken: null, reader } })
  })
})

describe('keyed in-flight renewal', () => {
  it('shares one renewal between requests presenting the same token, then forgets it', async () => {
    let release!: (value: RenewResult) => void
    const refresh = vi.fn(() => new Promise<RenewResult>(resolve => { release = resolve }))
    const renew = createRenewer(refresh)

    const first = renew('http://gateway', 'refresh-1')
    const second = renew('http://gateway', 'refresh-1')
    expect(refresh).toHaveBeenCalledTimes(1)
    release(renewed())
    expect(await first).toBe(await second)

    void renew('http://gateway', 'refresh-1')
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('never shares a renewal across refresh tokens or gateways', () => {
    const refresh = vi.fn(() => new Promise<RenewResult>(() => undefined))
    const renew = createRenewer(refresh)
    void renew('http://gateway', 'reader-one')
    void renew('http://gateway', 'reader-two')
    void renew('http://other-gateway', 'reader-one')
    expect(refresh).toHaveBeenCalledTimes(3)
  })

  it('forgets a failed renewal so the next request tries again', async () => {
    const refresh = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(renewed())
    const renew = createRenewer(refresh)
    await expect(renew('g', 't')).rejects.toThrow('boom')
    await expect(renew('g', 't')).resolves.toEqual(renewed())
  })
})

describe('calling the gateway as the reader', () => {
  const held = { accessToken: 'access-1', refreshToken: 'refresh-1' }

  it('uses the access token as is when the gateway accepts it', async () => {
    const call = vi.fn(async () => ok())
    const renew = vi.fn()
    expect(await callAsReader(held, true, call, renew)).toEqual({ ok: true, data: { fine: true }, cookies: [] })
    expect(call).toHaveBeenCalledWith('access-1')
    expect(renew).not.toHaveBeenCalled()
  })

  it('renews once on a 401, retries once and hands back the rotated cookies', async () => {
    const call = vi.fn(async (token: string) => token === 'access-1' ? refused(401, 'READER_AUTH_REQUIRED') : ok())
    const renew = vi.fn(async () => renewed())
    const result = await callAsReader(held, true, call, renew)
    expect(result).toEqual({ ok: true, data: { fine: true }, cookies: sessionCookies({ accessToken: 'access-2', refreshToken: 'refresh-2' }, true) })
    expect(call.mock.calls).toEqual([['access-1'], ['access-2']])
    expect(renew).toHaveBeenCalledExactlyOnceWith('refresh-1')
  })

  it('renews first when the access cookie has expired and is gone', async () => {
    const call = vi.fn(async () => ok())
    const result = await callAsReader({ refreshToken: 'refresh-1' }, false, call, async () => renewed())
    expect(result.ok).toBe(true)
    expect(call.mock.calls).toEqual([['access-2']])
    expect(result.cookies).toHaveLength(2)
  })

  it('sets only the access cookie when it lost the rotation race', async () => {
    const result = await callAsReader({ refreshToken: 'refresh-1' }, true, async () => ok(), async () => renewed(null))
    expect(result.cookies).toEqual(['blich_access=access-2; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=900'])
  })

  it.each([
    ['no cookies at all', {}],
    ['a dead session', { refreshToken: 'refresh-1' }],
    ['a refused access token and a dead session', held],
  ])('clears the cookies and reports READER_SIGNED_OUT with %s', async (_label, tokens) => {
    const call = vi.fn(async () => refused(401, 'READER_AUTH_REQUIRED'))
    const result = await callAsReader(tokens, true, call, async () => ({ status: 'signed-out' }))
    expect(result).toEqual({ ok: false, statusCode: 401, code: 'READER_SIGNED_OUT', cookies: clearedCookies(true) })
  })

  it('keeps the cookies and fails with 503 when renewal fails for a platform reason', async () => {
    const result = await callAsReader({ refreshToken: 'refresh-1' }, true, async () => ok(), async () => ({ status: 'unavailable' }))
    expect(result).toEqual({ ok: false, statusCode: 503, code: 'READER_SESSION_UNAVAILABLE', cookies: [] })
  })

  it('passes other gateway errors through with status and code, without renewing', async () => {
    const renew = vi.fn()
    const result = await callAsReader(held, true, async () => refused(422, 'COMMENT_TOO_LONG'), renew)
    expect(result).toEqual({ ok: false, statusCode: 422, code: 'COMMENT_TOO_LONG', cookies: [] })
    expect(renew).not.toHaveBeenCalled()
  })

  it('does not renew a second time when the retry is refused too', async () => {
    const renew = vi.fn(async () => renewed())
    const result = await callAsReader(held, true, async () => refused(401, 'READER_AUTH_REQUIRED'), renew)
    expect(renew).toHaveBeenCalledOnce()
    expect(result).toMatchObject({ ok: false, statusCode: 401, code: 'READER_AUTH_REQUIRED' })
    expect(result.cookies).toHaveLength(2)
  })
})

describe('reader session routes', () => {
  let site: Awaited<ReturnType<typeof startSite>> | undefined
  afterEach(async () => {
    await site?.close()
    site = undefined
  })
  const routes = [
    { method: 'get' as const, path: '/api/reader/session', module: '../../server/api/reader/session.get.ts' },
    { method: 'post' as const, path: '/api/reader/session', module: '../../server/api/reader/session.post.ts' },
    { method: 'delete' as const, path: '/api/reader/session', module: '../../server/api/reader/session.delete.ts' },
  ]
  const start = async (gateway: (call: GatewayCall) => GatewayAnswer | Promise<GatewayAnswer>) => {
    site = await startSite(routes, gateway)
    return site
  }
  const json = (origin: string | undefined, body?: unknown, cookie?: string): RequestInit => ({
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const tokens = { access_token: 'access-1', refresh_token: 'refresh-1', reader: { ...reader, email: 'leak@example.com' } }

  it('answers signed-out without calling the gateway when there are no cookies', async () => {
    const { request, calls } = await start(() => ({ status: 500 }))
    const response = await request('/api/reader/session')
    expect(await response.json()).toEqual({ signedIn: false })
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(calls).toHaveLength(0)
  })

  it('signs in: forwards the ID token once, sets HttpOnly cookies, returns only the reader', async () => {
    const { request, calls, origin } = await start(() => ({ data: tokens }))
    const response = await request('/api/reader/session', { method: 'POST', ...json(origin, { idToken: 'firebase-id-token' }) })

    expect(response.status).toBe(200)
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ signedIn: true, reader })
    for (const secret of ['access-1', 'refresh-1', 'firebase-id-token', 'leak@example.com']) expect(text).not.toContain(secret)
    expect(response.headers.getSetCookie()).toEqual([
      'blich_access=access-1; Path=/; HttpOnly; SameSite=Lax; Max-Age=900',
      'blich_refresh=refresh-1; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000',
    ])
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(calls.map(call => [call.method, call.path, call.body])).toEqual([
      ['POST', 'reader-auth/exchange', { idToken: 'firebase-id-token' }],
    ])
  })

  it('forwards the display name a first-time reader typed, and nothing else from the request', async () => {
    const { request, calls, origin } = await start(() => ({ data: tokens }))
    const response = await request('/api/reader/session', {
      method: 'POST',
      ...json(origin, { idToken: 'firebase-id-token', displayName: '  Ada Typed  ', email: 'leak@example.com', uid: 'x' }),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ signedIn: true, reader })
    expect(calls.map(call => [call.method, call.path, call.body])).toEqual([
      ['POST', 'reader-auth/exchange', { idToken: 'firebase-id-token', displayName: '  Ada Typed  ' }],
    ])
  })

  it('forwards an empty name as it is, so the gateway answers that a name is required', async () => {
    const { request, calls, origin } = await start(() => ({ status: 422, data: { code: 'READER_NAME_REQUIRED', message: 'gateway words', statusCode: 422 } }))
    const response = await request('/api/reader/session', { method: 'POST', ...json(origin, { idToken: 'x', displayName: '' }) })
    expect(response.status).toBe(422)
    expect((await response.json()).data).toEqual({ code: 'READER_NAME_REQUIRED' })
    expect(calls[0]?.body).toEqual({ idToken: 'x', displayName: '' })
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it.each([
    ['a number', 42],
    ['null', null],
    ['an object', { name: 'Ada' }],
    ['over the raw limit', 'x'.repeat(401)],
  ])('rejects a display name that is %s before the gateway is called', async (_label, displayName) => {
    const { request, origin, calls } = await start(() => ({ data: tokens }))
    const response = await request('/api/reader/session', { method: 'POST', ...json(origin, { idToken: 'x', displayName }) })
    expect(response.status).toBe(400)
    expect(response.headers.getSetCookie()).toEqual([])
    expect(calls).toHaveLength(0)
  })

  it('passes the gateway\'s 400 for an over-long name on as a 400, with no cookies', async () => {
    const { request, origin } = await start(() => ({ status: 400, data: { message: 'Validation failed', statusCode: 400 } }))
    const response = await request('/api/reader/session', { method: 'POST', ...json(origin, { idToken: 'x', displayName: 'x'.repeat(101) }) })
    expect(response.status).toBe(400)
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it.each([
    ['no Origin header', undefined],
    ['another site', 'https://evil.example'],
  ])('refuses a sign-in and a sign-out from %s before the gateway is called', async (_label, origin) => {
    const { request, calls } = await start(() => ({ data: tokens }))
    const signIn = await request('/api/reader/session', { method: 'POST', ...json(origin, { idToken: 'x' }) })
    const signOut = await request('/api/reader/session', { method: 'DELETE', ...json(origin, undefined, 'blich_refresh=refresh-1') })
    expect(signIn.status).toBe(403)
    expect(signOut.status).toBe(403)
    expect(signIn.headers.getSetCookie()).toEqual([])
    expect(signOut.headers.getSetCookie()).toEqual([])
    expect(calls).toHaveLength(0)
  })

  it.each([
    [403, 'READER_EMAIL_UNVERIFIED'],
    [401, 'READER_TOKEN_INVALID'],
    [422, 'READER_NAME_REQUIRED'],
    [429, 'READER_SIGN_IN_RATE_LIMITED'],
  ])('passes a %s refusal on as data.code %s, without the gateway message or cookies', async (status, code) => {
    const { request, origin } = await start(() => ({ status, data: { code, message: 'gateway words', statusCode: status }, headers: { 'retry-after': '42' } }))
    const response = await request('/api/reader/session', { method: 'POST', ...json(origin, { idToken: 'x' }) })
    const text = await response.text()
    expect(response.status).toBe(status)
    expect(JSON.parse(text).data).toEqual({ code })
    expect(text).not.toContain('gateway words')
    expect(response.headers.getSetCookie()).toEqual([])
    if (status === 429) expect(response.headers.get('retry-after')).toBe('42')
  })

  it.each([
    ['a gateway 5xx', (): GatewayAnswer => ({ status: 500, data: { code: 'DATABASE_ERROR' } })],
    ['an unreachable gateway', (): GatewayAnswer => new Error('connect ECONNREFUSED')],
    ['a 200 without tokens', (): GatewayAnswer => ({ data: { reader } })],
  ])('reports %s as READER_SIGN_IN_UNAVAILABLE', async (_label, gateway) => {
    const { request, origin } = await start(gateway)
    const response = await request('/api/reader/session', { method: 'POST', ...json(origin, { idToken: 'x' }) })
    expect(response.status).toBe(503)
    expect((await response.json()).data).toEqual({ code: 'READER_SIGN_IN_UNAVAILABLE' })
  })

  it('rejects a sign-in without an ID token', async () => {
    const { request, origin, calls } = await start(() => ({ data: tokens }))
    const response = await request('/api/reader/session', { method: 'POST', ...json(origin, { idToken: 42 }) })
    expect(response.status).toBe(400)
    expect(calls).toHaveLength(0)
  })

  it('reports the signed-in reader with the access token from the cookie', async () => {
    const { request, calls } = await start(() => ({ data: { ...reader, email: 'leak@example.com' } }))
    const response = await request('/api/reader/session', { headers: { cookie: 'blich_access=access-1; blich_refresh=refresh-1' } })
    expect(await response.json()).toEqual({ signedIn: true, reader })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ path: 'reader-auth/me', headers: { authorization: 'Bearer access-1' } })
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it('passes the staff answer through and nothing else the gateway knows about the account', async () => {
    const staffAccount = { staff_user_id: '11111111-1111-4111-8111-111111111111', staffUserId: '11111111-1111-4111-8111-111111111111', role: 'admin', email: 'leak@example.com' }
    const { request, calls } = await start(() => ({ data: { ...reader, isStaff: true, ...staffAccount, user: staffAccount } }))
    const response = await request('/api/reader/session', { headers: { cookie: 'blich_access=access-1; blich_refresh=refresh-1' } })

    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ signedIn: true, reader: { ...reader, isStaff: true } })
    for (const secret of ['11111111-1111-4111-8111-111111111111', 'admin', 'leak@example.com', 'staff_user_id', 'staffUserId']) expect(text).not.toContain(secret)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(calls.map(call => call.path)).toEqual(['reader-auth/me'])
  })

  it('asks the gateway on every call, so a staff answer that changes is seen without a new sign-in', async () => {
    let isStaff = true
    const { request, calls } = await start(() => ({ data: { ...reader, isStaff } }))
    const ask = async () => (await request('/api/reader/session', { headers: { cookie: 'blich_access=access-1; blich_refresh=refresh-1' } })).json()

    expect(await ask()).toEqual({ signedIn: true, reader: { ...reader, isStaff: true } })
    isStaff = false
    expect(await ask()).toEqual({ signedIn: true, reader: { ...reader, isStaff: false } })
    expect(calls.map(call => call.path)).toEqual(['reader-auth/me', 'reader-auth/me'])
  })

  it.each([['true'], [1], [{ yes: true }], [null], [undefined]])('reports not staff unless the gateway says exactly true (%j)', async isStaff => {
    const { request } = await start(() => ({ data: { ...reader, isStaff } }))
    const response = await request('/api/reader/session', { headers: { cookie: 'blich_access=access-1' } })
    expect(await response.json()).toEqual({ signedIn: true, reader: { ...reader, isStaff: false } })
  })

  it('renews an expired access token once and updates the cookies', async () => {
    const { request, calls } = await start(call => {
      if (call.path === 'reader-auth/refresh') return { data: { access_token: 'access-2', refresh_token: 'refresh-2', reader } }
      return call.headers.authorization === 'Bearer access-2' ? { data: reader } : { status: 401, data: { code: 'READER_AUTH_REQUIRED' } }
    })
    const response = await request('/api/reader/session', { headers: { cookie: 'blich_refresh=refresh-1' } })
    expect(await response.json()).toEqual({ signedIn: true, reader })
    expect(calls.map(call => call.path)).toEqual(['reader-auth/refresh', 'reader-auth/me'])
    expect(calls[0]!.body).toEqual({ refreshToken: 'refresh-1' })
    expect(response.headers.getSetCookie()).toEqual([
      'blich_access=access-2; Path=/; HttpOnly; SameSite=Lax; Max-Age=900',
      'blich_refresh=refresh-2; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000',
    ])
  })

  it('gives every request that waited on one renewal its own cookies', async () => {
    let refreshes = 0
    const { request } = await start(async call => {
      if (call.path !== 'reader-auth/refresh') return { data: reader }
      refreshes += 1
      await new Promise(resolve => setTimeout(resolve, 50))
      return { data: { access_token: 'access-2', refresh_token: 'refresh-2', reader } }
    })
    const responses = await Promise.all([1, 2, 3].map(() =>
      request('/api/reader/session', { headers: { cookie: 'blich_refresh=refresh-1' } })))
    expect(refreshes).toBe(1)
    for (const response of responses) expect(response.headers.getSetCookie()).toHaveLength(2)
  })

  it('answers signed-out and clears the cookies when the session is dead', async () => {
    const { request } = await start(() => ({ status: 401, data: { code: 'READER_SESSION_INVALID' } }))
    const response = await request('/api/reader/session', { headers: { cookie: 'blich_access=old; blich_refresh=dead' } })
    expect(await response.json()).toEqual({ signedIn: false })
    expect(response.headers.getSetCookie().map(cookie => cookie.split(';')[0])).toEqual(['blich_access=', 'blich_refresh='])
  })

  it('keeps the cookies, answers 503 and logs when renewal fails for a platform reason', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { request } = await start(() => ({ status: 503, data: { code: 'READER_SIGN_IN_UNAVAILABLE' } }))
      const response = await request('/api/reader/session', { headers: { cookie: 'blich_refresh=refresh-1' } })
      expect(response.status).toBe(503)
      expect(response.headers.getSetCookie()).toEqual([])
      expect(log).toHaveBeenCalledWith('reader_session_refresh_failed status=503')
      expect(JSON.stringify(log.mock.calls)).not.toContain('refresh-1')
    } finally {
      log.mockRestore()
    }
  })

  it('signs out: ends the gateway session with the refresh cookie and clears both cookies', async () => {
    const { request, calls, origin } = await start(() => ({ data: { success: true } }))
    const response = await request('/api/reader/session', { method: 'DELETE', ...json(origin, undefined, 'blich_access=access-1; blich_refresh=refresh-1') })
    expect(await response.json()).toEqual({ signedIn: false })
    expect(calls.map(call => [call.path, call.body])).toEqual([['reader-auth/sign-out', { refreshToken: 'refresh-1' }]])
    expect(response.headers.getSetCookie().map(cookie => cookie.split(';')[0])).toEqual(['blich_access=', 'blich_refresh='])
  })

  it('still clears the cookies when the gateway cannot be reached at sign-out', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { request, origin } = await start(() => new Error('down'))
      const response = await request('/api/reader/session', { method: 'DELETE', ...json(origin, undefined, 'blich_refresh=refresh-1') })
      expect(response.status).toBe(200)
      expect(response.headers.getSetCookie()).toHaveLength(2)
    } finally {
      log.mockRestore()
    }
  })
})
