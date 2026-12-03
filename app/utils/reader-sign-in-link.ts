// Everything about an emailed sign-in link that needs no Firebase code. This file
// is safe to load on every page: recognising a link address must not fetch the SDK.

type QueryValue = string | null | (string | null)[] | undefined

// What Firebase adds to the address it sends the reader back to.
const LINK_PARAMETERS = ['apiKey', 'oobCode', 'mode', 'lang', 'continueUrl', 'tenantId']
const EMAIL_KEY = 'blich-reader-sign-in-email'
export const READER_EMAIL_MAX_LENGTH = 254

const single = (value: QueryValue): string | undefined => {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : undefined
}

/** True when the address is one an emailed sign-in link lands on. Reads the address alone. */
export function isReaderSignInLink(query: Record<string, QueryValue>): boolean {
  return single(query.mode) === 'signIn' && !!single(query.oobCode)
}

/** The same query without the parts Firebase added, for the address bar once the link is spent. */
export function withoutSignInLink<T>(query: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(query).filter(([name]) => !LINK_PARAMETERS.includes(name)))
}

// The place on the page a link sign-in returns to, carried in the query because a
// fragment may not survive the trip through the email. Only the comments are a place.
export const SIGN_IN_PLACE_PARAMETER = 'readerAt'
const COMMENTS_PLACE = 'comments'
const COMMENTS_HASH = '#comments'

/**
 * Where an emailed link brings the reader back to: the page they asked from,
 * without a fragment and without the remains of an earlier link. Asked from the
 * comments, it carries the place marker instead of the fragment.
 */
export function signInContinueUrl(href: string): string {
  const url = new URL(href)
  for (const name of LINK_PARAMETERS) url.searchParams.delete(name)
  url.searchParams.delete(SIGN_IN_PLACE_PARAMETER)
  if (url.hash === COMMENTS_HASH) url.searchParams.set(SIGN_IN_PLACE_PARAMETER, COMMENTS_PLACE)
  url.hash = ''
  return url.href
}

/**
 * The address once a link is spent or given up: what Firebase added and the
 * place marker are gone, and a marker for the comments becomes the fragment, so
 * the page scrolls there. Any other marker value is dropped and changes nothing.
 */
export function addressAfterSignInLink<T extends QueryValue>(
  address: { path: string; query: Record<string, T>; hash: string },
): { path: string; query: Record<string, T>; hash: string } {
  const { [SIGN_IN_PLACE_PARAMETER]: place, ...query } = withoutSignInLink(address.query)
  return { path: address.path, query, hash: single(place) === COMMENTS_PLACE ? COMMENTS_HASH : address.hash }
}

/** Trims what was typed; undefined when it cannot be an email address. */
export function readerEmailFrom(value: string): string | undefined {
  const email = value.trim()
  return email.length <= READER_EMAIL_MAX_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined
}

// The reader's own typed email is the one thing sign-in keeps in browser storage,
// only while they wait for the link: it is stored with the time it was typed
// and dropped once it is a day old. Storage may be unavailable; the reader is
// then asked to confirm the address when the link is opened.
export const SIGN_IN_EMAIL_MAX_AGE_MS = 24 * 60 * 60 * 1000

type EmailStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const browserStore = (): EmailStore | undefined => {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

export function rememberSignInEmail(email: string, store = browserStore(), now = Date.now()): void {
  try {
    store?.setItem(EMAIL_KEY, JSON.stringify({ email, savedAt: now }))
  } catch {
    // Nothing to do: the reader confirms the address instead.
  }
}

/**
 * The waiting email, or undefined. A value that is a day old, or is not what
 * `rememberSignInEmail` wrote, is removed on the way. It reads storage only, so
 * it also serves as the clean-up that runs on every page.
 */
export function recallSignInEmail(store = browserStore(), now = Date.now()): string | undefined {
  try {
    const raw = store?.getItem(EMAIL_KEY)
    if (raw == null) return undefined
    const kept = parseKeptEmail(raw)
    const email = kept && now - kept.savedAt < SIGN_IN_EMAIL_MAX_AGE_MS && kept.savedAt <= now
      ? readerEmailFrom(kept.email)
      : undefined
    if (!email) store?.removeItem(EMAIL_KEY)
    return email
  } catch {
    return undefined
  }
}

function parseKeptEmail(raw: string): { email: string; savedAt: number } | undefined {
  try {
    const value = JSON.parse(raw) as { email?: unknown; savedAt?: unknown } | null
    return typeof value?.email === 'string' && typeof value.savedAt === 'number' && Number.isFinite(value.savedAt)
      ? { email: value.email, savedAt: value.savedAt }
      : undefined
  } catch {
    return undefined
  }
}

export function forgetSignInEmail(store = browserStore()): void {
  try {
    store?.removeItem(EMAIL_KEY)
  } catch {
    // Nothing was kept.
  }
}
