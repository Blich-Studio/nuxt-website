import type { H3Event } from 'h3'
import type { Reader } from '~/types/reader'

// Reader session cookies and renewal. The first half of this file is pure, so it
// can be tested without a running server; the h3 wrappers follow.

export const READER_ACCESS_COOKIE = 'blich_access'
export const READER_REFRESH_COOKIE = 'blich_refresh'
export const READER_ACCESS_MAX_AGE = 900
export const READER_REFRESH_MAX_AGE = 2_592_000

const GATEWAY_TIMEOUT_MS = 8000

export interface ReaderTokens {
  accessToken: string
  /** null when another request rotated the session first: keep the cookie already held. */
  refreshToken: string | null
  reader: Reader
}

export type RenewResult =
  | { status: 'renewed'; tokens: ReaderTokens }
  | { status: 'signed-out' }
  | { status: 'unavailable' }

export interface GatewayReply {
  status: number
  data: unknown
  /** Seconds, from the gateway's Retry-After header, when it sent one. */
  retryAfter?: number
}

export function isLocalHost(host: string | undefined): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host ?? '')
}

function cookie(name: string, value: string, lifetime: string, secure: boolean): string {
  return `${name}=${value}; Path=/; HttpOnly;${secure ? ' Secure;' : ''} SameSite=Lax; ${lifetime}`
}

export function sessionCookies(tokens: Pick<ReaderTokens, 'accessToken' | 'refreshToken'>, secure: boolean): string[] {
  const cookies = [cookie(READER_ACCESS_COOKIE, tokens.accessToken, `Max-Age=${READER_ACCESS_MAX_AGE}`, secure)]
  if (tokens.refreshToken) {
    cookies.push(cookie(READER_REFRESH_COOKIE, tokens.refreshToken, `Max-Age=${READER_REFRESH_MAX_AGE}`, secure))
  }
  return cookies
}

export function clearedCookies(secure: boolean): string[] {
  return [READER_ACCESS_COOKIE, READER_REFRESH_COOKIE]
    .map(name => cookie(name, '', 'Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT', secure))
}

/** State-changing reader routes accept only requests the site's own pages made. */
export function isSameOrigin(origin: string | undefined, host: string | undefined, siteOrigin?: string): boolean {
  if (!origin || !host) return false
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
  return parsed.host === host.toLowerCase() || (!!siteOrigin && parsed.origin === siteOrigin)
}

/** Copies only the fields a response may carry; anything else the gateway sent is dropped. */
export function toReader(value: unknown): Reader | null {
  if (!value || typeof value !== 'object') return null
  const { id, displayName, avatarUrl, isStaff } = value as Record<string, unknown>
  if (typeof id !== 'string' || typeof displayName !== 'string') return null
  return { id, displayName, avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : null, isStaff: isStaff === true }
}

export function toReaderTokens(value: unknown): ReaderTokens | null {
  if (!value || typeof value !== 'object') return null
  const body = value as Record<string, unknown>
  const reader = toReader(body.reader)
  if (!reader || typeof body.access_token !== 'string' || !body.access_token) return null
  return {
    accessToken: body.access_token,
    refreshToken: typeof body.refresh_token === 'string' && body.refresh_token ? body.refresh_token : null,
    reader,
  }
}

export function gatewayErrorCode(data: unknown): string | undefined {
  const code = (data as { code?: unknown } | null | undefined)?.code
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{2,63}$/.test(code) ? code : undefined
}

/**
 * Reads the gateway's answer to a refresh. Only "the session is gone" signs the
 * reader out; a platform failure keeps the cookies and is logged.
 */
export function readRenewal(reply: GatewayReply, log: (message: string) => void = console.error): RenewResult {
  if (reply.status === 200) {
    const tokens = toReaderTokens(reply.data)
    if (tokens) return { status: 'renewed', tokens }
  } else if (reply.status === 401 || reply.status === 400) {
    return { status: 'signed-out' }
  }
  log(`reader_session_refresh_failed status=${reply.status}`)
  return { status: 'unavailable' }
}

/**
 * Shares one renewal between requests that present the same refresh token to the
 * same gateway, and only while it is in flight. Never shared across identities.
 */
export function createRenewer(refresh: (gateway: string, refreshToken: string) => Promise<RenewResult>) {
  const inFlight = new Map<string, Promise<RenewResult>>()
  return function renew(gateway: string, refreshToken: string): Promise<RenewResult> {
    const key = gateway + '\0' + refreshToken
    const pending = inFlight.get(key)
    if (pending) return pending
    const request = refresh(gateway, refreshToken).finally(() => {
      if (inFlight.get(key) === request) inFlight.delete(key)
    })
    inFlight.set(key, request)
    return request
  }
}

export type ReaderCallResult =
  | { ok: true; data: unknown; cookies: string[] }
  | { ok: false; statusCode: number; code?: string; cookies: string[] }

/**
 * One gateway call as the reader: send the access token, renew once when it is
 * missing or refused, retry once. `cookies` is what the response must set.
 */
export async function callAsReader(
  held: { accessToken?: string; refreshToken?: string },
  secure: boolean,
  call: (accessToken: string) => Promise<GatewayReply>,
  renew: (refreshToken: string) => Promise<RenewResult>,
): Promise<ReaderCallResult> {
  const settle = (reply: GatewayReply, cookies: string[]): ReaderCallResult => reply.status >= 200 && reply.status < 300
    ? { ok: true, data: reply.data, cookies }
    : { ok: false, statusCode: reply.status, code: gatewayErrorCode(reply.data), cookies }

  if (held.accessToken) {
    const first = await call(held.accessToken)
    if (first.status !== 401) return settle(first, [])
  }
  if (!held.refreshToken) {
    return { ok: false, statusCode: 401, code: 'READER_SIGNED_OUT', cookies: clearedCookies(secure) }
  }
  const renewal = await renew(held.refreshToken)
  if (renewal.status === 'signed-out') {
    return { ok: false, statusCode: 401, code: 'READER_SIGNED_OUT', cookies: clearedCookies(secure) }
  }
  if (renewal.status === 'unavailable') {
    return { ok: false, statusCode: 503, code: 'READER_SESSION_UNAVAILABLE', cookies: [] }
  }
  // Every response that waited on this renewal sets the rotated cookies itself.
  return settle(await call(renewal.tokens.accessToken), sessionCookies(renewal.tokens, secure))
}

// ---------------------------------------------------------------------------
// h3 wrappers
// ---------------------------------------------------------------------------

export function readerGatewayBase(event: H3Event): string {
  const base = (useRuntimeConfig(event).apiUrl || '').trim().replace(/\/$/, '')
  if (!base) throw createError({ statusCode: 503, statusMessage: 'Reader service unavailable' })
  return base
}

/** Calls the gateway and always answers: a network failure or timeout reads as 503. */
export async function gatewayRequest(
  base: string,
  path: string,
  options: { method?: string; body?: Record<string, unknown>; accessToken?: string } = {},
): Promise<GatewayReply> {
  try {
    const response = await $fetch.raw<unknown>(base + '/' + path, {
      method: (options.method || (options.body ? 'POST' : 'GET')) as 'GET',
      body: options.body,
      headers: options.accessToken ? { authorization: 'Bearer ' + options.accessToken } : undefined,
      timeout: GATEWAY_TIMEOUT_MS,
      retry: 0,
      ignoreResponseError: true,
    })
    const retryAfter = Number.parseInt(response.headers.get('retry-after') || '', 10)
    return { status: response.status, data: response._data, ...(retryAfter > 0 ? { retryAfter } : {}) }
  } catch {
    return { status: 503, data: undefined }
  }
}

export const renewReaderSession = createRenewer(async (gateway, refreshToken) =>
  readRenewal(await gatewayRequest(gateway, 'reader-auth/refresh', { body: { refreshToken } })))

export function useSecureCookies(event: H3Event): boolean {
  return !isLocalHost(getRequestHeader(event, 'host'))
}

export function heldReaderTokens(event: H3Event): { accessToken?: string; refreshToken?: string } {
  return { accessToken: getCookie(event, READER_ACCESS_COOKIE), refreshToken: getCookie(event, READER_REFRESH_COOKIE) }
}

export function writeCookies(event: H3Event, cookies: string[]): void {
  for (const value of cookies) appendResponseHeader(event, 'set-cookie', value)
}

export function requireSameOrigin(event: H3Event): void {
  const siteOrigin = useRuntimeConfig(event).public.siteOrigin
  if (!isSameOrigin(getRequestHeader(event, 'origin'), getRequestHeader(event, 'host'), siteOrigin)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }
}
