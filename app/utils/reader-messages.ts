// Reader-facing text for sign-in refusals. The site never shows gateway messages.
const UNAVAILABLE = 'Sign-in is unavailable right now. Please try again later.'

const byCode: Record<string, string> = {
  READER_EMAIL_UNVERIFIED: 'Google has not confirmed the email address on this account, so we can’t sign you in with it.',
  READER_TOKEN_INVALID: 'That sign-in didn’t go through. Please try again.',
  READER_PROVIDER_NOT_ALLOWED: 'That way of signing in isn’t available here.',
  READER_NAME_REQUIRED: 'Your Google account has no name we can show. Add one to your Google account, then try again.',
  READER_SIGN_IN_RATE_LIMITED: 'Too many sign-in attempts. Wait a minute and try again.',
  READER_SIGN_IN_UNAVAILABLE: UNAVAILABLE,
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, then press the button again.',
  'auth/network-request-failed': 'We couldn’t reach Google. Check your connection and try again.',
  'auth/unauthorized-domain': UNAVAILABLE,
}

// The reader closed Google's window or pressed the button twice: not an error.
const silent = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'])

/** Returns the text to show, or undefined when nothing should be shown. */
export function readerSignInMessage(code: string | undefined): string | undefined {
  if (code && silent.has(code)) return undefined
  return (code && Object.hasOwn(byCode, code) ? byCode[code] : undefined) ?? UNAVAILABLE
}

/** The stable code inside whatever a failed sign-in threw: a route error or a Firebase error. */
export function readerErrorCode(error: unknown): string | undefined {
  const value = error as { data?: { data?: { code?: unknown }; code?: unknown }; code?: unknown } | null | undefined
  const code = value?.data?.data?.code ?? value?.data?.code ?? value?.code
  return typeof code === 'string' ? code : undefined
}
