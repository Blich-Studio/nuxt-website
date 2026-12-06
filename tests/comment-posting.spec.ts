import { describe, expect, it, vi } from 'vitest'
import { commentChangeErrorCode, commentChangeErrorMessage, commentErrorCode, commentErrorMessage } from '../app/utils/comment-messages'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { composerView, deleteComment, deleteQuestion, editComment, pageAfterChange, postComment, type CommentDraft, type ComposerFacts } from '../app/utils/comment-posting'

// What the comment form does with a post: the steps, without a browser.

const PARENT = '8f0c1c1e-4b56-4a6e-9d70-0d1f3a0f6f22'
// The shape of a failed $fetch to a site route.
const routeError = (statusCode: number, code?: string) =>
  Object.assign(new Error('route error'), { statusCode, data: { statusCode, statusMessage: 'gateway words', data: code ? { code } : undefined } })

function setup(post: (body: CommentDraft) => Promise<unknown> = async () => ({ id: 'new' })) {
  const deps = {
    post: vi.fn(post),
    reloadList: vi.fn(async (_kind: 'comment' | 'reply') => undefined),
    recheckSession: vi.fn(async () => undefined),
  }
  return deps
}

describe('posting a comment', () => {
  it('posts the trimmed text and reads page one again', async () => {
    const deps = setup()
    expect(await postComment(deps, { content: '  First words \n' })).toEqual({ ok: true, listStale: false })
    expect(deps.post.mock.calls).toEqual([[{ content: 'First words' }]])
    expect(deps.reloadList.mock.calls).toEqual([['comment']])
    expect(deps.recheckSession).not.toHaveBeenCalled()
  })

  it('posts a reply with its parent and reads the current page again', async () => {
    const deps = setup()
    expect(await postComment(deps, { content: 'A reply', parentId: PARENT })).toEqual({ ok: true, listStale: false })
    expect(deps.post.mock.calls).toEqual([[{ content: 'A reply', parentId: PARENT }]])
    expect(deps.reloadList.mock.calls).toEqual([['reply']])
  })

  it('still counts as posted when the list cannot be read again', async () => {
    const deps = setup()
    deps.reloadList.mockRejectedValueOnce(new Error('list down'))
    expect(await postComment(deps, { content: 'Stored' })).toEqual({ ok: true, listStale: true })
  })

  it.each([[''], ['   \n'], ['x'.repeat(3001)]])('does not send text that cannot be a comment (%#)', async content => {
    const deps = setup()
    expect(await postComment(deps, { content })).toEqual({
      ok: false, code: 'COMMENT_INVALID', message: 'Write a comment of up to 3000 characters.', signedOut: false,
    })
    expect(deps.post).not.toHaveBeenCalled()
  })

  it('sends exactly 3000 characters', async () => {
    const deps = setup()
    expect((await postComment(deps, { content: 'x'.repeat(3000) })).ok).toBe(true)
  })

  it.each([
    [routeError(429, 'READER_COMMENT_RATE_LIMITED'), 'You’re posting too fast. Wait a minute and try again.'],
    // The gateway's shared throttle answers 429 without a code: not this reader's limit.
    [routeError(429), 'Your comment could not be saved. Please try again.'],
    [routeError(404, 'COMMENT_TARGET_NOT_FOUND'), 'Comments are closed here: this page is no longer published.'],
    [routeError(400, 'COMMENT_PARENT_INVALID'), 'The comment you’re replying to is no longer there. You can post this as a new comment instead.'],
    [routeError(400, 'COMMENT_INVALID'), 'Write a comment of up to 3000 characters.'],
    [routeError(500), 'Your comment could not be saved. Please try again.'],
    [routeError(503, 'READER_SESSION_UNAVAILABLE'), 'Your comment could not be saved. Please try again.'],
    [routeError(403), 'Your comment could not be saved. Please try again.'],
    [new TypeError('Failed to fetch'), 'Your comment could not be saved. Please try again.'],
  ])('says what happened in plain words and reloads nothing (%#)', async (error, message) => {
    const deps = setup(async () => { throw error })
    const outcome = await postComment(deps, { content: 'Kept text' })
    expect(outcome).toMatchObject({ ok: false, message, signedOut: false })
    expect(message).not.toContain('gateway words')
    expect(deps.reloadList).not.toHaveBeenCalled()
    expect(deps.recheckSession).not.toHaveBeenCalled()
  })

  it.each([[routeError(401, 'READER_SIGNED_OUT')], [routeError(401)]])(
    'tells a reader whose session ended, and asks the session route again (%#)',
    async error => {
      const deps = setup(async () => { throw error })
      const outcome = await postComment(deps, { content: 'Written while signed out' })
      expect(outcome).toEqual({
        ok: false,
        code: 'READER_SIGNED_OUT',
        message: 'You’ve been signed out, so your comment wasn’t posted. Sign in again to post it. Your text is still here.',
        signedOut: true,
      })
      expect(deps.recheckSession).toHaveBeenCalledTimes(1)
      expect(deps.reloadList).not.toHaveBeenCalled()
    },
  )

  it('reports the ended session even when the session route cannot be asked', async () => {
    const deps = setup(async () => { throw routeError(401, 'READER_SIGNED_OUT') })
    deps.recheckSession.mockRejectedValueOnce(new Error('offline'))
    expect(await postComment(deps, { content: 'Kept' })).toMatchObject({ ok: false, signedOut: true })
  })

  it('can be sent again after signing in: the same draft posts', async () => {
    let signedIn = false
    const deps = setup(async () => {
      if (!signedIn) throw routeError(401, 'READER_SIGNED_OUT')
      return { id: 'new' }
    })
    const draft = { content: 'Written before the session ended' }
    expect((await postComment(deps, draft)).ok).toBe(false)
    signedIn = true
    expect(await postComment(deps, draft)).toEqual({ ok: true, listStale: false })
    expect(deps.post.mock.calls).toEqual([[draft], [draft]])
  })
})

describe("changing one's own comment", () => {
  const SAVE_FAILED = 'Your changes could not be saved. Please try again.'
  const DELETE_FAILED = 'Your comment could not be deleted. Please try again.'
  const TOO_FAST = 'You’re making changes too fast. Wait a minute and try again.'
  function changing(send: () => Promise<unknown> = async () => undefined) {
    return {
      patch: vi.fn((_body: { content: string }) => send()),
      remove: vi.fn(send),
      reloadList: vi.fn(async () => undefined),
      recheckSession: vi.fn(async () => undefined),
    }
  }
  const failing = (error: unknown) => changing(async () => { throw error })

  it('saves the trimmed text and reads the list again', async () => {
    const deps = changing()
    expect(await editComment(deps, { content: '  Corrected words \n' })).toEqual({ ok: true, listStale: false })
    expect(deps.patch.mock.calls).toEqual([[{ content: 'Corrected words' }]])
    expect(deps.reloadList).toHaveBeenCalledTimes(1)
    expect(deps.recheckSession).not.toHaveBeenCalled()
    expect(deps.remove).not.toHaveBeenCalled()
  })

  it('deletes and reads the list again', async () => {
    const deps = changing()
    expect(await deleteComment(deps)).toEqual({ ok: true, listStale: false })
    expect(deps.remove).toHaveBeenCalledTimes(1)
    expect(deps.reloadList).toHaveBeenCalledTimes(1)
    expect(deps.patch).not.toHaveBeenCalled()
  })

  it('still counts as done when the list cannot be read again', async () => {
    const deps = changing()
    deps.reloadList.mockRejectedValue(new Error('list down'))
    expect(await editComment(deps, { content: 'Stored' })).toEqual({ ok: true, listStale: true })
    expect(await deleteComment(deps)).toEqual({ ok: true, listStale: true })
  })

  it.each([[''], ['   \n'], ['x'.repeat(3001)]])('does not send text that cannot be a comment (%#)', async content => {
    const deps = changing()
    expect(await editComment(deps, { content })).toEqual({
      ok: false, code: 'COMMENT_INVALID', message: 'Write a comment of up to 3000 characters.', signedOut: false, gone: false, listStale: false,
    })
    expect(deps.patch).not.toHaveBeenCalled()
    expect(deps.reloadList).not.toHaveBeenCalled()
  })

  it('sends exactly 3000 characters', async () => {
    expect((await editComment(changing(), { content: 'x'.repeat(3000) })).ok).toBe(true)
  })

  it('says a comment that is gone is no longer there, and reads the list again', async () => {
    const error = routeError(404, 'COMMENT_NOT_FOUND')
    const edit = failing(error)
    expect(await editComment(edit, { content: 'Too late' })).toEqual({
      ok: false, code: 'COMMENT_NOT_FOUND', message: 'This comment is no longer there, so your changes weren’t saved.', signedOut: false, gone: true, listStale: false,
    })
    expect(edit.reloadList).toHaveBeenCalledTimes(1)
    expect(edit.recheckSession).not.toHaveBeenCalled()

    const remove = failing(error)
    remove.reloadList.mockRejectedValueOnce(new Error('list down'))
    expect(await deleteComment(remove)).toEqual({
      ok: false, code: 'COMMENT_NOT_FOUND', message: 'This comment is no longer there.', signedOut: false, gone: true, listStale: true,
    })
  })

  it.each([[routeError(401, 'READER_SIGNED_OUT')], [routeError(401)]])(
    'tells a reader whose session ended, asks the session route again, and reloads nothing (%#)',
    async error => {
      const edit = failing(error)
      expect(await editComment(edit, { content: 'Written while signed out' })).toEqual({
        ok: false,
        code: 'READER_SIGNED_OUT',
        message: 'You’ve been signed out, so your changes weren’t saved. Sign in again to save them. Your text is still here.',
        signedOut: true,
        gone: false,
        listStale: false,
      })
      expect(edit.recheckSession).toHaveBeenCalledTimes(1)
      expect(edit.reloadList).not.toHaveBeenCalled()

      const remove = failing(error)
      remove.recheckSession.mockRejectedValueOnce(new Error('offline'))
      expect(await deleteComment(remove)).toMatchObject({
        ok: false,
        message: 'You’ve been signed out, so the comment wasn’t deleted. Sign in again to delete it.',
        signedOut: true,
        gone: false,
      })
      expect(remove.reloadList).not.toHaveBeenCalled()
    },
  )

  it.each([
    [routeError(429, 'READER_COMMENT_RATE_LIMITED'), TOO_FAST, TOO_FAST],
    // The gateway's shared throttle answers 429 without a code: not this reader's limit.
    [routeError(429), SAVE_FAILED, DELETE_FAILED],
    [routeError(400, 'COMMENT_INVALID'), 'Write a comment of up to 3000 characters.', DELETE_FAILED],
    [routeError(400, 'VALIDATION_ERROR'), 'Write a comment of up to 3000 characters.', DELETE_FAILED],
    [routeError(500), SAVE_FAILED, DELETE_FAILED],
    // A 404 without the code (a gateway that lacks the route) does not mean the comment is gone.
    [routeError(404), SAVE_FAILED, DELETE_FAILED],
    [routeError(404, 'SOMETHING_NEW'), SAVE_FAILED, DELETE_FAILED],
    [routeError(503, 'READER_SESSION_UNAVAILABLE'), SAVE_FAILED, DELETE_FAILED],
    [routeError(403), SAVE_FAILED, DELETE_FAILED],
    [new TypeError('Failed to fetch'), SAVE_FAILED, DELETE_FAILED],
  ])('says what happened in plain words and reloads nothing (%#)', async (error, saving, deleting) => {
    for (const [outcome, message] of [
      [await editComment(failing(error), { content: 'Kept text' }), saving],
      [await deleteComment(failing(error)), deleting],
    ] as const) {
      expect(outcome).toMatchObject({ ok: false, message, signedOut: false, gone: false, listStale: false })
      expect(message).not.toContain('gateway words')
    }
    const deps = failing(error)
    await editComment(deps, { content: 'Kept text' })
    await deleteComment(deps)
    expect(deps.reloadList).not.toHaveBeenCalled()
    expect(deps.recheckSession).not.toHaveBeenCalled()
  })

  it('can be saved again after signing in: the same text is sent', async () => {
    let signedIn = false
    const deps = changing(async () => {
      if (!signedIn) throw routeError(401, 'READER_SIGNED_OUT')
    })
    const draft = { content: 'Edited before the session ended' }
    expect((await editComment(deps, draft)).ok).toBe(false)
    signedIn = true
    expect(await editComment(deps, draft)).toEqual({ ok: true, listStale: false })
    expect(deps.patch.mock.calls).toEqual([[draft], [draft]])
  })

  it('never shows a code it does not know, or a gateway message', () => {
    for (const code of ['SOMETHING_NEW', undefined, 'toString', 'COMMENT_TARGET_NOT_FOUND']) {
      expect(commentChangeErrorMessage('edit', code)).toBe(SAVE_FAILED)
      expect(commentChangeErrorMessage('delete', code)).toBe(DELETE_FAILED)
    }
    expect(commentChangeErrorCode(routeError(404, 'SOMETHING_NEW'))).toBe('SOMETHING_NEW')
    expect(commentChangeErrorCode(routeError(404))).toBeUndefined()
    expect(commentChangeErrorCode(routeError(404, 'COMMENT_NOT_FOUND'))).toBe('COMMENT_NOT_FOUND')
    expect(commentChangeErrorCode(routeError(500, 'SOMETHING_NEW'))).toBe('SOMETHING_NEW')
    expect(commentChangeErrorCode(new Error('offline'))).toBeUndefined()
    // A post that meets a 404 without a code is not told a comment is gone.
    expect(commentErrorCode(routeError(404))).toBeUndefined()
  })

  it('asks before a delete, naming the replies when there are some', () => {
    expect(deleteQuestion(false)).toBe('Delete this comment?')
    expect(deleteQuestion(true)).toBe('Delete this comment and the replies under it?')
  })

  it('steps back a page only when a later page emptied', () => {
    // Page 2 held one comment and it was deleted: the list shows page 1.
    expect(pageAfterChange(2, 0, 1)).toBe(1)
    expect(pageAfterChange(3, 0, 2)).toBe(2)
    // Pages disappeared behind it as well: the last one that exists.
    expect(pageAfterChange(5, 0, 2)).toBe(2)
    expect(pageAfterChange(2, 0, 0)).toBe(1)
    // Still something on the page, or already on the first: stay.
    expect(pageAfterChange(2, 3, 2)).toBe(2)
    expect(pageAfterChange(1, 0, 0)).toBe(1)
    expect(pageAfterChange(1, 5, 1)).toBe(1)
  })

  it('is wired to the page: the thread rereads and steps back, the actions call the two routes', () => {
    const read = (name: string) => readFileSync(join(import.meta.dirname, '..', 'app/components/' + name + '.vue'), 'utf8')
    const thread = read('CommentThread')
    expect(thread).toMatch(/pageAfterChange\(page\.value, data\.value\?\.data\.length \?\? 0, data\.value\?\.meta\.totalPages \?\? 0\)/)
    expect(thread).toMatch(/:reload="reloadAfterChange"/)
    const actions = read('CommentOwnActions')
    expect(actions).toMatch(/'\/api\/reader\/comments\/' \+ props\.commentId/)
    expect(actions).toMatch(/editComment\(\{\s*patch: body => \$fetch\(route\.value, \{ method: 'PATCH', body \}\)/)
    expect(actions).toMatch(/deleteComment\(\{\s*remove: \(\) => \$fetch\(route\.value, \{ method: 'DELETE' \}\)/)
    // Offered only on the reader's own comment, and the question comes from the core.
    expect(actions).toMatch(/const mine = computed\(\(\) => reader\.value\?\.id === props\.authorId\)/)
    expect(actions).toMatch(/const question = computed\(\(\) => deleteQuestion\(props\.hasReplies\)\)/)
  })
})

describe('comment messages', () => {
  it('never shows a code it does not know, or a gateway message', () => {
    expect(commentErrorMessage('SOMETHING_NEW')).toBe('Your comment could not be saved. Please try again.')
    expect(commentErrorMessage(undefined)).toBe('Your comment could not be saved. Please try again.')
    expect(commentErrorMessage('toString')).toBe('Your comment could not be saved. Please try again.')
  })

  it('prefers the route code, and falls back to what the status implies', () => {
    expect(commentErrorCode(routeError(429, 'READER_COMMENT_RATE_LIMITED'))).toBe('READER_COMMENT_RATE_LIMITED')
    expect(commentErrorCode(routeError(401, 'SOMETHING_NEW'))).toBe('READER_SIGNED_OUT')
    expect(commentErrorCode(routeError(500, 'SOMETHING_NEW'))).toBe('SOMETHING_NEW')
    expect(commentErrorCode(new Error('offline'))).toBeUndefined()
  })
})

describe('what the main composer shows', () => {
  // Signed out, sign-in offered, session read, nothing written.
  const facts = (over: Partial<ComposerFacts> = {}): ComposerFacts =>
    ({ asked: true, sessionKnown: true, signInOffered: true, signedIn: false, hasText: false, ...over })

  it('shows nothing yet until the session route has answered', () => {
    expect(composerView(facts({ asked: false }))).toBe('pending')
    expect(composerView(facts({ asked: false, sessionKnown: false, signInOffered: false }))).toBe('pending')
  })

  it('shows the form to a signed-in reader', () => {
    expect(composerView(facts({ signedIn: true }))).toBe('form')
    expect(composerView(facts({ signedIn: true, hasText: true }))).toBe('form')
  })

  it('shows the sign-in prompt to a signed-out reader', () => {
    expect(composerView(facts())).toBe('sign-in')
  })

  it('sign-in not offered: a line that commenting is not available, no form', () => {
    expect(composerView(facts({ signInOffered: false }))).toBe('unavailable')
    // Not for a signed-in reader either, and not while the form holds text.
    expect(composerView(facts({ signInOffered: false, signedIn: true }))).toBe('unavailable')
    expect(composerView(facts({ signInOffered: false, signedIn: true, hasText: true }))).toBe('unavailable')
  })

  it('who is signed in is unknown: a line asking to reload, no form', () => {
    expect(composerView(facts({ sessionKnown: false }))).toBe('unknown')
    // Unknown wins over what the page believes about sign-in being offered.
    expect(composerView(facts({ sessionKnown: false, signInOffered: false }))).toBe('unknown')
  })

  it('a signed-out reader keeps the form while it holds text', () => {
    expect(composerView(facts({ hasText: true }))).toBe('form')
    expect(composerView(facts({ hasText: true, signInOffered: false }))).toBe('unavailable')
    expect(composerView(facts({ hasText: true, sessionKnown: false }))).toBe('form')
    // Once the text is gone, the form gives way again.
    expect(composerView(facts({ hasText: false }))).toBe('sign-in')
  })

  it('is what the component shows: each line belongs to one state', () => {
    const composer = readFileSync(join(import.meta.dirname, '..', 'app/components/CommentComposer.vue'), 'utf8')
    expect(composer).toMatch(/showForm = computed\(\(\) => view\.value === 'form'/)
    expect(composer).toMatch(/v-if="view === 'unknown'"[^>]*>We couldn’t check whether you’re signed in\. Reload the page to comment\./)
    expect(composer).toMatch(/v-else-if="view === 'sign-in'"[\s\S]*?Sign in to comment/)
    expect(composer).toMatch(/v-else-if="view === 'unavailable'"[^>]*>Commenting is not available right now\./)
    // The template decides nothing itself about the session.
    expect(composer.split('<template>')[1]).not.toMatch(/v-(?:else-)?if="[^"]*(?:!session|asked)/)
  })
})
