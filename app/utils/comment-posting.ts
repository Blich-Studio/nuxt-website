// Posting a comment as a pure core: the steps, with the route call and the page
// handed in. `CommentComposer.vue` wires it to the form; the tests run it with
// stand-ins. Note: the text being written lives in the form's memory only and
// is never put in browser storage.
import { COMMENT_INVALID, COMMENT_MAX_LENGTH, commentErrorCode, commentErrorMessage, READER_SIGNED_OUT } from './comment-messages'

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
