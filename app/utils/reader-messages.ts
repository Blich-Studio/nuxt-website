// Reader-facing text for sign-in refusals. The site never shows gateway messages.
const UNAVAILABLE = 'Sign-in is unavailable right now. Please try again later.'
const LINK_SPENT = 'This sign-in link has already been used or has expired.'
const BAD_EMAIL = 'Enter a valid email address.'

// Codes the site sets itself, beside the gateway's and Firebase's.
export const READER_LINK_WRONG_EMAIL = 'READER_LINK_WRONG_EMAIL'
export const READER_LINK_TIMED_OUT = 'READER_LINK_TIMED_OUT'
export const READER_SIGN_IN_TIMED_OUT = 'READER_SIGN_IN_TIMED_OUT'
export const READER_NAME_TOO_LONG = 'READER_NAME_TOO_LONG'

const byCode: Record<string, string> = {
  READER_EMAIL_UNVERIFIED: 'The email address on that account could not be confirmed, so we can’t sign you in with it. You can sign in with a link sent to your email instead.',
  READER_TOKEN_INVALID: 'That sign-in didn’t go through. Please try again.',
  READER_PROVIDER_NOT_ALLOWED: 'That way of signing in isn’t available here.',
  READER_NAME_REQUIRED: 'Enter the name you want shown with your comments.',
  READER_SIGN_IN_RATE_LIMITED: 'Too many sign-in attempts. Wait a minute and try again.',
  READER_SIGN_IN_UNAVAILABLE: UNAVAILABLE,
  [READER_NAME_TOO_LONG]: 'Use a name of 100 characters or fewer.',
  [READER_LINK_WRONG_EMAIL]: 'That isn’t the address this link was sent to. Check it and try again.',
  [READER_LINK_TIMED_OUT]: 'This sign-in link has timed out. Send a new one to finish signing in.',
  [READER_SIGN_IN_TIMED_OUT]: 'That took too long, so the sign-in timed out. Please sign in again.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, then press the button again.',
  'auth/network-request-failed': 'We couldn’t reach the sign-in service. Check your connection and try again.',
  'auth/unauthorized-domain': UNAVAILABLE,
  'auth/invalid-email': BAD_EMAIL,
  'auth/missing-email': BAD_EMAIL,
  'auth/invalid-action-code': LINK_SPENT,
  'auth/expired-action-code': LINK_SPENT,
  'auth/argument-error': 'This sign-in link is incomplete, so it can’t be used.',
  'auth/quota-exceeded': 'No more sign-in emails can be sent today. Please try again tomorrow.',
  'auth/too-many-requests': 'Too many attempts. Wait a little and try again.',
  'auth/user-disabled': 'This account can’t be used to sign in here.',
}

// The reader closed Google's window or pressed the button twice: not an error.
const silent = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'])

// A link Firebase will never accept, whatever address is given with it: used,
// expired, or an address the sign-in code cannot read as a link at all.
const spent = new Set(['auth/invalid-action-code', 'auth/expired-action-code', 'auth/argument-error'])

/** Returns the text to show, or undefined when nothing should be shown. */
export function readerSignInMessage(code: string | undefined): string | undefined {
  if (code && silent.has(code)) return undefined
  return (code && Object.hasOwn(byCode, code) ? byCode[code] : undefined) ?? UNAVAILABLE
}

/** True when an emailed link can never be completed: used, expired or unreadable. */
export function isSpentLinkCode(code: string | undefined): boolean {
  return !!code && spent.has(code)
}

/** The stable code inside whatever a failed sign-in threw: a route error or a Firebase error. */
export function readerErrorCode(error: unknown): string | undefined {
  const value = error as { data?: { data?: { code?: unknown }; code?: unknown }; code?: unknown } | null | undefined
  const code = value?.data?.data?.code ?? value?.data?.code ?? value?.code
  return typeof code === 'string' ? code : undefined
}

/** The HTTP status of a failed route call, when it carried one. */
export function readerErrorStatus(error: unknown): number | undefined {
  const value = error as { statusCode?: unknown; status?: unknown; response?: { status?: unknown } } | null | undefined
  const status = value?.statusCode ?? value?.status ?? value?.response?.status
  return typeof status === 'number' ? status : undefined
}
