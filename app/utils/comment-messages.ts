import { readerErrorCode, readerErrorStatus } from './reader-messages'

// Reader-facing text for a comment that was not saved. The site never shows
// gateway messages; it maps the stable code (or, failing that, the status).
export const COMMENT_MAX_LENGTH = 3000
export const COMMENT_INVALID = 'COMMENT_INVALID'
export const READER_SIGNED_OUT = 'READER_SIGNED_OUT'

const NOT_SAVED = 'Your comment could not be saved. Please try again.'

const byCode: Record<string, string> = {
  READER_COMMENT_RATE_LIMITED: 'You’re posting too fast. Wait a minute and try again.',
  [READER_SIGNED_OUT]: 'You’ve been signed out, so your comment wasn’t posted. Sign in again to post it. Your text is still here.',
  [COMMENT_INVALID]: 'Write a comment of up to 3000 characters.',
  COMMENT_TARGET_NOT_FOUND: 'Comments are closed here: this page is no longer published.',
  COMMENT_PARENT_INVALID: 'The comment you’re replying to is no longer there. You can post this as a new comment instead.',
}

const codeByStatus: Record<number, string> = {
  400: COMMENT_INVALID,
  401: READER_SIGNED_OUT,
}

/** The stable code of a failed post: the route's own, else the one its status implies. */
export function commentErrorCode(error: unknown): string | undefined {
  const code = readerErrorCode(error)
  if (code && Object.hasOwn(byCode, code)) return code
  const status = readerErrorStatus(error)
  return status === undefined ? code : codeByStatus[status] ?? code
}

export function commentErrorMessage(code: string | undefined): string {
  return (code && Object.hasOwn(byCode, code) ? byCode[code] : undefined) ?? NOT_SAVED
}
