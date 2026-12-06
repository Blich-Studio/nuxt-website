// Posting a comment as a pure core: the steps, with the route call and the page
// handed in. `CommentComposer.vue` wires it to the form; the tests run it with
// stand-ins. Note: the text being written lives in the form's memory only and
// is never put in browser storage.
import {
  COMMENT_INVALID,
  COMMENT_MAX_LENGTH,
  COMMENT_NOT_FOUND,
  commentChangeErrorCode,
  commentChangeErrorMessage,
  commentErrorCode,
  commentErrorMessage,
  READER_SIGNED_OUT,
  type CommentChange,
} from './comment-messages'

export interface CommentDraft {
  content: string
  /** Set for a reply: the top-level comment it answers. */
  parentId?: string
}

export interface CommentPostingDeps {
  /** `POST /api/reader/comments/:section/:id`. Rejects with the route's error. */
  post: (body: CommentDraft) => Promise<unknown>
  /** Reads the anonymous list again: page one for a comment, the current page for a reply. */
  reloadList: (kind: 'comment' | 'reply') => Promise<void>
  /** Asks the session route again, so the page learns the reader is signed out. */
  recheckSession: () => Promise<void>
}

export type CommentPostOutcome =
  /** Stored. `listStale` when the list could not be read again: the comment shows after a reload. */
  | { ok: true; listStale: boolean }
  /** Not stored; the form keeps the text. `signedOut` when the reason is a session that ended. */
  | { ok: false; code: string | undefined; message: string; signedOut: boolean }

export async function postComment(deps: CommentPostingDeps, draft: CommentDraft): Promise<CommentPostOutcome> {
  const content = draft.content.trim()
  if (!content || content.length > COMMENT_MAX_LENGTH) {
    return { ok: false, code: COMMENT_INVALID, message: commentErrorMessage(COMMENT_INVALID), signedOut: false }
  }
  try {
    await deps.post(draft.parentId ? { content, parentId: draft.parentId } : { content })
  } catch (error) {
    const code = commentErrorCode(error)
    const signedOut = code === READER_SIGNED_OUT
    // The form gives way to "sign in" only once the page knows; a failed check changes nothing.
    if (signedOut) await deps.recheckSession().catch(() => undefined)
    return { ok: false, code, message: commentErrorMessage(code), signedOut }
  }
  const listStale = await deps.reloadList(draft.parentId ? 'reply' : 'comment').then(() => false, () => true)
  return { ok: true, listStale }
}

export interface CommentChangeDeps {
  /** `PATCH` or `DELETE /api/reader/comments/:id`. Rejects with the route's error. */
  send: () => Promise<unknown>
  /** Reads the current page of the anonymous list again, stepping back when it emptied. */
  reloadList: () => Promise<void>
  /** Asks the session route again, so the page learns the reader is signed out. */
  recheckSession: () => Promise<void>
}

export type CommentChangeOutcome =
  /** Done. `listStale` when the list could not be read again. */
  | { ok: true; listStale: boolean }
  /**
   * Not done. `signedOut` when the session ended: an edit keeps its text.
   * `gone` when the comment is no longer there: the list was read again
   * (`listStale` when that failed) and the comment leaves the page.
   */
  | { ok: false; code: string | undefined; message: string; signedOut: boolean; gone: boolean; listStale: boolean }

async function changeComment(change: CommentChange, deps: CommentChangeDeps): Promise<CommentChangeOutcome> {
  const reread = () => deps.reloadList().then(() => false, () => true)
  try {
    await deps.send()
  } catch (error) {
    const code = commentChangeErrorCode(error)
    const signedOut = code === READER_SIGNED_OUT
    const gone = code === COMMENT_NOT_FOUND
    if (signedOut) await deps.recheckSession().catch(() => undefined)
    const listStale = gone ? await reread() : false
    return { ok: false, code, message: commentChangeErrorMessage(change, code), signedOut, gone, listStale }
  }
  return { ok: true, listStale: await reread() }
}

/** Saves new text for the reader's own comment. `patch` gets the trimmed text. */
export async function editComment(
  deps: Omit<CommentChangeDeps, 'send'> & { patch: (body: { content: string }) => Promise<unknown> },
  draft: { content: string },
): Promise<CommentChangeOutcome> {
  const content = draft.content.trim()
  if (!content || content.length > COMMENT_MAX_LENGTH) {
    const message = commentChangeErrorMessage('edit', COMMENT_INVALID)
    return { ok: false, code: COMMENT_INVALID, message, signedOut: false, gone: false, listStale: false }
  }
  return changeComment('edit', { ...deps, send: () => deps.patch({ content }) })
}

/** Deletes the reader's own comment, after they confirmed. */
export function deleteComment(
  deps: Omit<CommentChangeDeps, 'send'> & { remove: () => Promise<unknown> },
): Promise<CommentChangeOutcome> {
  return changeComment('delete', { ...deps, send: deps.remove })
}

/** The page to show after an edit or a delete: the one before, when this one emptied. */
export function pageAfterChange(page: number, shown: number, totalPages: number): number {
  if (shown > 0 || page <= 1) return page
  return Math.max(1, Math.min(page - 1, totalPages || 1))
}

/** What the reader is asked before a delete: the replies under a comment go with it. */
export function deleteQuestion(hasReplies: boolean): string {
  return hasReplies ? 'Delete this comment and the replies under it?' : 'Delete this comment?'
}

/** What the main composer shows where the form would be. */
export type ComposerView =
  /** Nothing yet: the session route has not answered. */
  | 'pending'
  | 'form'
  /** A prompt to sign in. */
  | 'sign-in'
  /** Sign-in is not offered: a line that commenting is not available. */
  | 'unavailable'
  /** Who is signed in could not be read: a line asking to reload. */
  | 'unknown'

export interface ComposerFacts {
  /** The session route has answered, or failed, at least once. */
  asked: boolean
  /** It answered: false when who is signed in is unknown. */
  sessionKnown: boolean
  /** Sign-in is offered. */
  signInOffered: boolean
  signedIn: boolean
  /** The form holds text the reader wrote. */
  hasText: boolean
}

export function composerView(facts: ComposerFacts): ComposerView {
  // Sign-in is known not to be offered: no form for anyone, whatever the form holds.
  if (facts.asked && facts.sessionKnown && !facts.signInOffered) return 'unavailable'
  // A signed-out reader keeps the form only while it holds text they wrote.
  if (facts.signedIn || facts.hasText) return 'form'
  if (!facts.asked) return 'pending'
  if (!facts.sessionKnown) return 'unknown'
  return 'sign-in'
}
