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

// Changing or deleting one's own comment has its own wording for the same codes.
export const COMMENT_NOT_FOUND = 'COMMENT_NOT_FOUND'
export type CommentChange = 'edit' | 'delete'

const changeFallback: Record<CommentChange, string> = {
  edit: 'Your changes could not be saved. Please try again.',
  delete: 'Your comment could not be deleted. Please try again.',
}

const changeByCode: Record<string, Record<CommentChange, string>> = {
  READER_COMMENT_RATE_LIMITED: {
    edit: 'You’re making changes too fast. Wait a minute and try again.',
    delete: 'You’re making changes too fast. Wait a minute and try again.',
  },
  [READER_SIGNED_OUT]: {
    edit: 'You’ve been signed out, so your changes weren’t saved. Sign in again to save them. Your text is still here.',
    delete: 'You’ve been signed out, so the comment wasn’t deleted. Sign in again to delete it.',
  },
  [COMMENT_INVALID]: { edit: byCode[COMMENT_INVALID]!, delete: changeFallback.delete },
  [COMMENT_NOT_FOUND]: {
    edit: 'This comment is no longer there, so your changes weren’t saved.',
    delete: 'This comment is no longer there.',
  },
}

// Note: no 404 here. Only the code COMMENT_NOT_FOUND means the comment is gone;
// a 404 without it (a gateway that lacks the route) must not hide a comment.
const changeCodeByStatus: Record<number, string> = {
  400: COMMENT_INVALID,
  401: READER_SIGNED_OUT,
}

/** The stable code of a failed edit or delete: the route's own, else the one its status implies. */
export function commentChangeErrorCode(error: unknown): string | undefined {
  const code = readerErrorCode(error)
  if (code && Object.hasOwn(changeByCode, code)) return code
  const status = readerErrorStatus(error)
  return status === undefined ? code : changeCodeByStatus[status] ?? code
}

export function commentChangeErrorMessage(change: CommentChange, code: string | undefined): string {
  return (code && Object.hasOwn(changeByCode, code) ? changeByCode[code]?.[change] : undefined) ?? changeFallback[change]
}
