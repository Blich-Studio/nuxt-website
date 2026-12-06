import { describe, expect, it, vi } from 'vitest'
import type { ReaderSession } from '../app/types/reader'
import type { ReaderSignIn } from '../app/utils/firebase-reader-sign-in'
import { createReaderSignInFlow, type ReaderSignInNotice, type ReaderSignInView } from '../app/utils/reader-sign-in-flow'

const reader = { id: '7f0c1c1e-4b56-4a6e-9d70-0d1f3a0f6f11', displayName: 'Ada Typed', avatarUrl: null, isStaff: false }
const signedIn: ReaderSession = { signedIn: true, reader }
const PAGE = 'http://localhost:3002/blog/a-post'
const LINK = `${PAGE}?apiKey=key&oobCode=code&mode=signIn&lang=en`
const EMAIL = 'ada@example.com'

const routeError = (statusCode: number, code?: string) => ({ statusCode, data: { data: code ? { code } : undefined } })
const firebaseError = (code: string) => Object.assign(new Error(code), { code })

/** A promise the test settles when it chooses, to stand in for a request on its way. */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

/** The flow with stand-ins for the browser, Firebase and the session route. Nothing here can send an email. */
function setup(options: { href?: string; storedEmail?: string; available?: boolean } = {}) {
  const view = { value: 'choose' as ReaderSignInView }
  const notice = { value: null as ReaderSignInNotice | null }
  const busy = { value: false }
  const dialogOpen = { value: false }
  const session = { value: { signedIn: false } as ReaderSession | null }
  const stored = { email: options.storedEmail }
  const address = { href: options.href ?? PAGE, cleared: 0 }

  const firebase = {
    signInWithGoogle: vi.fn<ReaderSignIn['signInWithGoogle']>(async () => 'google-id-token'),
    sendLink: vi.fn<ReaderSignIn['sendLink']>(async () => undefined),
    completeLink: vi.fn<ReaderSignIn['completeLink']>(async () => 'link-id-token'),
    close: vi.fn<ReaderSignIn['close']>(async () => undefined),
  }
  let instance: ReaderSignIn | undefined
  const prepare = vi.fn(async () => (instance ??= firebase))
  const release = vi.fn(async () => { instance = undefined })
  const postSession = vi.fn<(body: { idToken: string; displayName?: string }) => Promise<ReaderSession>>(async () => signedIn)
  const endSession = vi.fn(async () => { session.value = { signedIn: false } })
  const loadSession = vi.fn(async () => undefined)

  const flow = createReaderSignInFlow({
    view,
    notice,
    busy,
    dialogOpen,
    session,
    available: () => options.available ?? true,
    ready: () => instance,
    prepare,
    release,
    postSession,
    loadSession,
    endSession,
    emails: {
      remember: email => { stored.email = email },
      recall: () => stored.email,
      forget: () => { stored.email = undefined },
    },
    address: { href: () => address.href, clearLink: () => { address.cleared += 1 } },
  })
  /** What the dialog does when it closes, however it closes. */
  const closeDialog = () => {
    dialogOpen.value = false
    flow.abandon()
  }
  return { flow, view, notice, busy, dialogOpen, session, stored, address, firebase, prepare, release, postSession, endSession, loadSession, closeDialog, held: () => instance }
}

/** A first-time reader who opened their link in the asking browser and now sees the name prompt. */
async function atNamePrompt() {
  const site = setup({ href: LINK, storedEmail: EMAIL })
  site.postSession.mockRejectedValueOnce(routeError(422, 'READER_NAME_REQUIRED'))
  await site.flow.completeLink()
  expect(site.view.value).toBe('name')
  return site
}

describe('signing in with an emailed link', () => {
  it('sends a link back to the asking page and keeps only the typed email', async () => {
    const site = setup({ href: `${PAGE}?tag=rust#comments` })
    site.flow.open()
    await site.flow.sendLink('  ada@example.com ')

    expect(site.firebase.sendLink.mock.calls).toEqual([[EMAIL, `${PAGE}?tag=rust&readerAt=comments`]])
    expect(site.stored.email).toBe(EMAIL)
    expect(site.view.value).toBe('sent')
    expect(site.notice.value).toBeNull()
    expect(site.postSession).not.toHaveBeenCalled()
    expect(site.busy.value).toBe(false)
  })

  it('refuses something that is not an email address without asking Firebase', async () => {
    const site = setup()
    site.flow.open()
    await site.flow.sendLink('ada')
    expect(site.firebase.sendLink).not.toHaveBeenCalled()
    expect(site.notice.value?.text).toBe('Enter a valid email address.')
    expect(site.stored.email).toBeUndefined()
  })

  it('says why when Firebase will not send, and stores nothing', async () => {
    const site = setup()
    site.firebase.sendLink.mockRejectedValueOnce(firebaseError('auth/quota-exceeded'))
    site.flow.open()
    await site.flow.sendLink(EMAIL)
    expect(site.view.value).toBe('choose')
    expect(site.notice.value?.text).toMatch(/No more sign-in emails/)
    expect(site.stored.email).toBeUndefined()
  })

  it('forgets the waiting email when the reader chooses another address', async () => {
    const site = setup()
    site.flow.open()
    await site.flow.sendLink(EMAIL)
    site.flow.chooseAgain()
    expect(site.stored.email).toBeUndefined()
    expect(site.view.value).toBe('choose')
  })

  it('new reader: asks for a name once, then signs in with the same token and that name', async () => {
    const site = await atNamePrompt()
    // The link is spent: the typed email and the link's remains in the address are gone.
    expect(site.firebase.completeLink.mock.calls).toEqual([[EMAIL, LINK]])
    expect(site.stored.email).toBeUndefined()
    expect(site.address.cleared).toBe(1)
    expect(site.notice.value).toBeNull()
    expect(site.session.value).toEqual({ signedIn: false })
    // Firebase stays for the second exchange.
    expect(site.release).not.toHaveBeenCalled()

    await site.flow.submitDisplayName('  Ada Typed  ')
    expect(site.postSession.mock.calls).toEqual([
      [{ idToken: 'link-id-token' }],
      [{ idToken: 'link-id-token', displayName: 'Ada Typed' }],
    ])
    expect(site.session.value).toEqual(signedIn)
    expect(site.dialogOpen.value).toBe(false)
    expect(site.release).toHaveBeenCalledTimes(1)
  })

  it('returning reader: signs in from the link with no prompt', async () => {
    const site = setup({ href: LINK, storedEmail: EMAIL })
    await site.flow.completeLink()
    expect(site.postSession.mock.calls).toEqual([[{ idToken: 'link-id-token' }]])
    expect(site.session.value).toEqual(signedIn)
    expect(site.dialogOpen.value).toBe(false)
    expect(site.stored.email).toBeUndefined()
    expect(site.release).toHaveBeenCalledTimes(1)
  })

  it('does nothing with a link address when sign-in is not offered', async () => {
    const site = setup({ href: LINK, storedEmail: EMAIL, available: false })
    await site.flow.completeLink()
    expect(site.dialogOpen.value).toBe(false)
    expect(site.prepare).not.toHaveBeenCalled()
  })

  it.each([[''], ['   '], ['​‮']])('bad name %j: not accepted in the browser, the prompt stays and says what is needed', async typed => {
    const site = await atNamePrompt()
    await site.flow.submitDisplayName(typed)
    expect(site.postSession).toHaveBeenCalledTimes(1)
    expect(site.view.value).toBe('name')
    expect(site.notice.value?.text).toBe('Enter the name you want shown with your comments.')
  })

  it('bad name: over 100 characters is not sent, and a 400 from the route keeps the prompt', async () => {
    const site = await atNamePrompt()
    await site.flow.submitDisplayName('x'.repeat(101))
    expect(site.postSession).toHaveBeenCalledTimes(1)
    expect(site.notice.value?.text).toBe('Use a name of 100 characters or fewer.')

    site.postSession.mockRejectedValueOnce(routeError(400))
    await site.flow.submitDisplayName('Ada')
    expect(site.view.value).toBe('name')
    expect(site.notice.value?.text).toBe('Use a name of 100 characters or fewer.')
    expect(site.release).not.toHaveBeenCalled()
  })

  it('prompt closed: no further post, Firebase released, nothing stored, not signed in', async () => {
    const site = await atNamePrompt()
    site.closeDialog()

    expect(site.release).toHaveBeenCalledTimes(1)
    expect(site.held()).toBeUndefined()
    expect(site.stored.email).toBeUndefined()
    expect(site.session.value).toEqual({ signedIn: false })
    // The token is gone with the prompt: a late submit posts nothing.
    await site.flow.submitDisplayName('Ada Typed')
    expect(site.postSession).toHaveBeenCalledTimes(1)
    expect(site.session.value).toEqual({ signedIn: false })
  })

  it('link opened elsewhere: asks to confirm the email before any sign-in code is fetched, then continues', async () => {
    const site = setup({ href: LINK })
    await site.flow.completeLink()
    expect(site.dialogOpen.value).toBe(true)
    expect(site.view.value).toBe('confirm')
    expect(site.notice.value).toBeNull()
    expect(site.prepare).not.toHaveBeenCalled()

    // A wrong address gets a plain message and is asked again.
    site.firebase.completeLink.mockRejectedValueOnce(firebaseError('auth/invalid-email'))
    await site.flow.completeLink('other@example.com')
    expect(site.view.value).toBe('confirm')
    expect(site.notice.value?.text).toBe('That isn’t the address this link was sent to. Check it and try again.')
    expect(site.postSession).not.toHaveBeenCalled()
    expect(site.address.cleared).toBe(0)

    await site.flow.completeLink(EMAIL)
    expect(site.firebase.completeLink.mock.calls.at(-1)).toEqual([EMAIL, LINK])
    expect(site.session.value).toEqual(signedIn)
    expect(site.address.cleared).toBe(1)
    expect(site.stored.email).toBeUndefined()
  })

  it('link opened elsewhere: a stored address that is not the link\'s is dropped and the reader is asked', async () => {
    const site = setup({ href: LINK, storedEmail: 'other@example.com' })
    site.firebase.completeLink.mockRejectedValueOnce(firebaseError('auth/invalid-email'))
    await site.flow.completeLink()
    expect(site.view.value).toBe('confirm')
    expect(site.stored.email).toBeUndefined()
  })

  it('link opened elsewhere and given up: the link leaves the address and nothing is kept', async () => {
    const site = setup({ href: LINK })
    await site.flow.completeLink()
    site.closeDialog()
    expect(site.address.cleared).toBe(1)
    expect(site.stored.email).toBeUndefined()
    expect(site.postSession).not.toHaveBeenCalled()
  })

  it.each([
    ['auth/invalid-action-code', 'This sign-in link has already been used or has expired.'],
    ['auth/expired-action-code', 'This sign-in link has already been used or has expired.'],
    ['auth/argument-error', 'This sign-in link is incomplete, so it can’t be used.'],
  ])('used, expired or unreadable link (%s): says so and offers a new link, with no session', async (code, text) => {
    const site = setup({ href: LINK, storedEmail: EMAIL })
    site.firebase.completeLink.mockRejectedValueOnce(firebaseError(code))
    await site.flow.completeLink()

    expect(site.view.value).toBe('spent')
    expect(site.notice.value).toEqual({ text, offerLink: false, retry: false })
    expect(site.postSession).not.toHaveBeenCalled()
    expect(site.session.value).toEqual({ signedIn: false })
    expect(site.stored.email).toBeUndefined()
    expect(site.address.cleared).toBe(1)
    expect(site.release).toHaveBeenCalledTimes(1)

    // "Send a new link" leads back to the email field, with fresh sign-in code.
    site.flow.chooseAgain()
    expect(site.view.value).toBe('choose')
    await site.flow.sendLink(EMAIL)
    expect(site.view.value).toBe('sent')
  })

  it('a spent link found after the reader gave up changes nothing on screen', async () => {
    const site = setup({ href: LINK, storedEmail: EMAIL })
    const releasing = deferred<void>()
    site.firebase.completeLink.mockRejectedValueOnce(firebaseError('auth/invalid-action-code'))
    site.release.mockImplementationOnce(() => releasing.promise)
    const completing = site.flow.completeLink()
    await vi.waitFor(() => expect(site.release).toHaveBeenCalledTimes(1))

    site.closeDialog()
    site.flow.open()
    releasing.resolve()
    await completing
    expect(site.view.value).toBe('choose')
    expect(site.notice.value).toBeNull()
  })

  it('name prompt outlasts ten minutes: says the link has timed out, offers a new one, no session', async () => {
    const site = await atNamePrompt()
    site.postSession.mockRejectedValueOnce(routeError(401, 'READER_TOKEN_INVALID'))
    await site.flow.submitDisplayName('Ada Typed')

    expect(site.view.value).toBe('spent')
    expect(site.notice.value?.text).toBe('This sign-in link has timed out. Send a new one to finish signing in.')
    expect(site.session.value).toEqual({ signedIn: false })
    expect(site.release).toHaveBeenCalledTimes(1)
    // The old token is not kept for another try.
    await site.flow.retry()
    expect(site.postSession).toHaveBeenCalledTimes(2)
  })
})

describe('an exchange that fails for a platform reason', () => {
  it.each([
    ['the platform is unavailable', routeError(503, 'READER_SIGN_IN_UNAVAILABLE'), 'Sign-in is unavailable right now. Please try again later.'],
    ['the network fails', new TypeError('Failed to fetch'), 'Sign-in is unavailable right now. Please try again later.'],
    ['the attempt limit is reached', routeError(429, 'READER_SIGN_IN_RATE_LIMITED'), 'Too many sign-in attempts. Wait a minute and try again.'],
  ])('first exchange, %s: keeps the token and Firebase and offers "Try again" with the same token', async (_label, failure, text) => {
    const site = setup({ href: LINK, storedEmail: EMAIL })
    site.postSession.mockRejectedValueOnce(failure)
    await site.flow.completeLink()

    expect(site.view.value).toBe('choose')
    expect(site.notice.value).toEqual({ text, offerLink: false, retry: true })
    expect(site.release).not.toHaveBeenCalled()
    expect(site.busy.value).toBe(false)

    await site.flow.retry()
    expect(site.postSession.mock.calls).toEqual([[{ idToken: 'link-id-token' }], [{ idToken: 'link-id-token' }]])
    // The spent link was never asked for a second token.
    expect(site.firebase.completeLink).toHaveBeenCalledTimes(1)
    expect(site.session.value).toEqual(signedIn)
    expect(site.release).toHaveBeenCalledTimes(1)
  })

  it('a retry can still lead to the name prompt', async () => {
    const site = setup({ href: LINK, storedEmail: EMAIL })
    site.postSession
      .mockRejectedValueOnce(routeError(503, 'READER_SIGN_IN_UNAVAILABLE'))
      .mockRejectedValueOnce(routeError(422, 'READER_NAME_REQUIRED'))
    await site.flow.completeLink()
    await site.flow.retry()
    expect(site.view.value).toBe('name')
    await site.flow.submitDisplayName('Ada Typed')
    expect(site.postSession.mock.calls.at(-1)).toEqual([{ idToken: 'link-id-token', displayName: 'Ada Typed' }])
    expect(site.session.value).toEqual(signedIn)
  })

  it('second exchange: the name prompt stays and the name can be sent again', async () => {
    const site = await atNamePrompt()
    site.postSession.mockRejectedValueOnce(routeError(503, 'READER_SIGN_IN_UNAVAILABLE'))
    await site.flow.submitDisplayName('Ada Typed')
    expect(site.view.value).toBe('name')
    expect(site.release).not.toHaveBeenCalled()
    await site.flow.submitDisplayName('Ada Typed')
    expect(site.session.value).toEqual(signedIn)
  })

  it('releases on close, and "Try again" then has nothing to send', async () => {
    const site = setup({ href: LINK, storedEmail: EMAIL })
    site.postSession.mockRejectedValueOnce(routeError(503, 'READER_SIGN_IN_UNAVAILABLE'))
    await site.flow.completeLink()
    site.closeDialog()
    expect(site.release).toHaveBeenCalledTimes(1)
    await site.flow.retry()
    expect(site.postSession).toHaveBeenCalledTimes(1)
  })

  it('starting another way of signing in drops the held token', async () => {
    const site = setup({ href: LINK, storedEmail: EMAIL })
    site.postSession.mockRejectedValueOnce(routeError(503, 'READER_SIGN_IN_UNAVAILABLE'))
    await site.flow.completeLink()
    await site.flow.sendLink(EMAIL)
    await site.flow.retry()
    expect(site.postSession).toHaveBeenCalledTimes(1)
  })
})

describe('a sign-in that answers after the reader gave up', () => {
  it.each([
    ['the dialog is closed', (site: ReturnType<typeof setup>) => site.closeDialog()],
    // The dialog closes itself, the same way, when the page path changes.
    ['the reader moves to another page', (site: ReturnType<typeof setup>) => site.closeDialog()],
  ])('%s while the request is on its way: the session is ended at once and not shown', async (_label, giveUp) => {
    const site = setup({ href: LINK, storedEmail: EMAIL })
    const answer = deferred<ReaderSession>()
    site.postSession.mockImplementationOnce(() => answer.promise)
    const completing = site.flow.completeLink()
    await vi.waitFor(() => expect(site.postSession).toHaveBeenCalledTimes(1))

    giveUp(site)
    answer.resolve(signedIn)
    await completing

    expect(site.endSession).toHaveBeenCalledTimes(1)
    expect(site.session.value).toEqual({ signedIn: false })
    expect(site.dialogOpen.value).toBe(false)
  })

  it('a refusal that arrives late shows nothing', async () => {
    const site = setup()
    site.flow.open()
    const answer = deferred<ReaderSession>()
    site.postSession.mockImplementationOnce(() => answer.promise)
    const signingIn = site.flow.signInWithGoogle()
    await vi.waitFor(() => expect(site.postSession).toHaveBeenCalledTimes(1))
    site.closeDialog()
    answer.reject(routeError(403, 'READER_EMAIL_UNVERIFIED'))
    await signingIn
    expect(site.notice.value).toBeNull()
    expect(site.endSession).not.toHaveBeenCalled()
  })
})

describe('signing in with Google', () => {
  it('opens Google\'s window from the click, before anything is awaited, and signs in', async () => {
    const site = setup()
    site.flow.open()
    await vi.waitFor(() => expect(site.held()).toBeDefined())
    const signingIn = site.flow.signInWithGoogle()
    expect(site.firebase.signInWithGoogle).toHaveBeenCalledTimes(1)
    await signingIn
    expect(site.postSession.mock.calls).toEqual([[{ idToken: 'google-id-token' }]])
    expect(site.session.value).toEqual(signedIn)
    expect(site.dialogOpen.value).toBe(false)
  })

  it('unverified identity: says the email could not be confirmed, with the one action to the email field', async () => {
    const site = setup()
    site.flow.open()
    site.postSession.mockRejectedValueOnce(routeError(403, 'READER_EMAIL_UNVERIFIED'))
    await site.flow.signInWithGoogle()

    expect(site.view.value).toBe('choose')
    expect(site.notice.value?.text).toMatch(/could not be confirmed/)
    expect(site.notice.value).toMatchObject({ offerLink: true, retry: false })
    expect(site.session.value).toEqual({ signedIn: false })
    // Refused for good: Firebase is released, and the open dialog gets a fresh instance.
    expect(site.release).toHaveBeenCalledTimes(1)
    await site.flow.retry()
    expect(site.postSession).toHaveBeenCalledTimes(1)
  })

  it('offers the emailed link for no other refusal', async () => {
    for (const [status, code] of [[401, 'READER_TOKEN_INVALID'], [403, 'READER_PROVIDER_NOT_ALLOWED']] as const) {
      const site = setup()
      site.flow.open()
      site.postSession.mockRejectedValueOnce(routeError(status, code))
      await site.flow.signInWithGoogle()
      expect(site.notice.value).toMatchObject({ offerLink: false, retry: false })
      expect(site.release).toHaveBeenCalledTimes(1)
    }
  })

  it('a Google account without a name gets the same prompt, and a slow answer says it timed out', async () => {
    const site = setup()
    site.flow.open()
    site.postSession.mockRejectedValueOnce(routeError(422, 'READER_NAME_REQUIRED'))
    await site.flow.signInWithGoogle()
    expect(site.view.value).toBe('name')

    site.postSession.mockRejectedValueOnce(routeError(401, 'READER_TOKEN_INVALID'))
    await site.flow.submitDisplayName('Ada')
    expect(site.view.value).toBe('choose')
    expect(site.notice.value?.text).toBe('That took too long, so the sign-in timed out. Please sign in again.')
  })

  it('a closed or blocked window keeps the instance for the next press', async () => {
    const site = setup()
    site.flow.open()
    await vi.waitFor(() => expect(site.held()).toBeDefined())
    site.firebase.signInWithGoogle.mockRejectedValueOnce(firebaseError('auth/popup-closed-by-user'))
    await site.flow.signInWithGoogle()
    expect(site.notice.value).toBeNull()
    site.firebase.signInWithGoogle.mockRejectedValueOnce(firebaseError('auth/popup-blocked'))
    await site.flow.signInWithGoogle()
    expect(site.notice.value?.text).toMatch(/blocked the Google window/)
    expect(site.release).not.toHaveBeenCalled()
    expect(site.postSession).not.toHaveBeenCalled()
  })

  it('signing in removes an email that was waiting for a link', async () => {
    const site = setup({ storedEmail: EMAIL })
    site.flow.open()
    await site.flow.signInWithGoogle()
    expect(site.stored.email).toBeUndefined()
  })
})
