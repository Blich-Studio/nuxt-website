// The sign-in flow as a pure core: every step of signing in with Google or an
// emailed link, with the browser, Firebase and the session route handed in.
// `useReader` wires it to the page; the tests run it with stand-ins.
import type { ReaderSession } from '../types/reader'
import type { ReaderSignIn } from './firebase-reader-sign-in'
import {
  isSpentLinkCode,
  READER_LINK_TIMED_OUT,
  READER_LINK_WRONG_EMAIL,
  READER_NAME_TOO_LONG,
  READER_SIGN_IN_TIMED_OUT,
  readerErrorCode,
  readerErrorStatus,
  readerSignInMessage,
} from './reader-messages'
import { cleanReaderName, readerNameProblem } from './reader-name'
import { readerEmailFrom, signInContinueUrl } from './reader-sign-in-link'

/**
 * What the sign-in dialog shows: the two ways in, "check your email", the email
 * to confirm for a link opened in another browser, the display name asked once,
 * a link that can no longer be used, or a wait while a link is completed.
 */
export type ReaderSignInView = 'choose' | 'sent' | 'confirm' | 'name' | 'spent' | 'working'

export interface ReaderSignInNotice {
  text: string
  /** The refusal was an unconfirmed email: offer the emailed link with one action. */
  offerLink: boolean
  /** The sign-in itself is still good: offer to send the same token again. */
  retry: boolean
}

interface Box<T> { value: T }

export interface ReaderSignInDeps {
  view: Box<ReaderSignInView>
  notice: Box<ReaderSignInNotice | null>
  busy: Box<boolean>
  dialogOpen: Box<boolean>
  session: Box<ReaderSession | null>
  /** Sign-in is configured and the privacy notice exists. */
  available: () => boolean
  /** The Firebase instance when it is already there, so a click can open Google's window at once. */
  ready: () => ReaderSignIn | undefined
  /** Fetches the sign-in code and creates the Firebase instance. */
  prepare: () => Promise<ReaderSignIn | undefined>
  /** Signs out of Firebase and deletes its app. */
  release: () => Promise<void>
  /** `POST /api/reader/session`. Rejects with the route's error. */
  postSession: (body: { idToken: string; displayName?: string }) => Promise<ReaderSession>
  /** Waits for the first answer of the session route. */
  loadSession: () => Promise<void>
  /** `DELETE /api/reader/session`, then asks the session route again. */
  endSession: () => Promise<void>
  emails: { remember: (email: string) => void; recall: () => string | undefined; forget: () => void }
  address: {
    href: () => string
    /** Removes what Firebase added to the address once the link is spent or given up. */
    clearLink: () => void
  }
}

export interface ReaderSignInFlow {
  open: () => void
  chooseAgain: () => void
  abandon: () => void
  signInWithGoogle: () => Promise<void>
  sendLink: (typed: string) => Promise<void>
  completeLink: (typed?: string) => Promise<void>
  submitDisplayName: (typed: string) => Promise<void>
  retry: () => Promise<void>
}

const UNAVAILABLE = 'READER_SIGN_IN_UNAVAILABLE'
// Not a refusal of this sign-in: the platform failed or asked the reader to wait.
const canBeSentAgain = (code: string): boolean => code === UNAVAILABLE || code === 'READER_SIGN_IN_RATE_LIMITED'

export function createReaderSignInFlow(deps: ReaderSignInDeps): ReaderSignInFlow {
  // Note: the Firebase ID token waits here, in memory only, while a first-time
  // reader types a display name or a failed exchange can be tried again. It is
  // never written to browser storage.
  let pendingIdToken: string | undefined
  let pendingMethod: 'google' | 'link' | undefined
  // The address an emailed link landed on, kept until the link is completed or given up.
  let pendingLink: string | undefined
  // Every sign-in step takes a number; closing the dialog moves it on, so a step
  // that answers after the reader gave up changes nothing.
  let attempt = 0

  function show(next: ReaderSignInView, code?: string, retry = false): void {
    deps.view.value = next
    const text = code ? readerSignInMessage(code) : undefined
    deps.notice.value = text ? { text, offerLink: code === 'READER_EMAIL_UNVERIFIED', retry } : null
  }

  function dropPending(): void {
    pendingIdToken = undefined
    pendingMethod = undefined
  }

  function endLink(): void {
    pendingLink = undefined
    deps.address.clearLink()
  }

  function open(): void {
    if (!deps.available()) return
    show('choose')
    deps.dialogOpen.value = true
    void deps.prepare()
  }

  /** Back to the two ways in, for another address or a new link. The old address is not kept. */
  function chooseAgain(): void {
    dropPending()
    deps.emails.forget()
    show('choose')
    void deps.prepare()
  }

  /**
   * Called when the dialog closes, however it closes. A reader who leaves the
   * name prompt or an opened link has no reader record and no session, and
   * nothing of the attempt stays in the browser.
   */
  function abandon(): void {
    attempt += 1
    deps.busy.value = false
    dropPending()
    if (pendingLink) {
      deps.emails.forget()
      endLink()
    }
    void deps.release()
  }

  function signInWithGoogle(): Promise<void> {
    const mine = ++attempt
    deps.busy.value = true
    dropPending()
    // Note: when the instance is ready, the Google window is opened here, before
    // anything is awaited. Only a press that beats the code's arrival waits first,
    // and a browser may then block the window; the reader presses again.
    const instance = deps.ready()
    const idToken = instance ? instance.signInWithGoogle() : deps.prepare().then(prepared => {
      if (!prepared) throw new Error('sign-in code unavailable')
      return prepared.signInWithGoogle()
    })
    return (async (): Promise<void> => {
      try {
        let token: string
        try {
          token = await idToken
        } catch (error) {
          // The window was blocked or closed: the instance stays for the next press.
          if (mine === attempt) show('choose', readerErrorCode(error) ?? UNAVAILABLE)
          return
        }
        if (mine !== attempt) return
        pendingMethod = 'google'
        await exchange(token, mine)
      } finally {
        if (mine === attempt) deps.busy.value = false
      }
    })()
  }

  /**
   * Asks Firebase to email a sign-in link back to this page. The answer is the
   * same whether or not the address is known: what the sender learns is decided
   * by Firebase alone.
   */
  async function sendLink(typed: string): Promise<void> {
    const email = readerEmailFrom(typed)
    if (!email) return show(deps.view.value, 'auth/invalid-email')
    const mine = ++attempt
    deps.busy.value = true
    dropPending()
    try {
      const instance = await deps.prepare()
      if (!instance) throw new Error('sign-in code unavailable')
      await instance.sendLink(email, signInContinueUrl(deps.address.href()))
      // Kept only so the link can finish in this browser without asking again.
      deps.emails.remember(email)
      if (mine === attempt) show('sent')
    } catch (error) {
      if (mine === attempt) show('choose', readerErrorCode(error) ?? UNAVAILABLE)
    } finally {
      if (mine === attempt) deps.busy.value = false
    }
  }

  /**
   * Completes a sign-in from an emailed link. Called without an address when a
   * page opens on a link (the email typed in this browser is used), and with
   * the address the reader confirms when the link was opened somewhere else.
   */
  async function completeLink(typed?: string): Promise<void> {
    if (!deps.available()) return
    pendingLink ??= deps.address.href()
    const link = pendingLink
    const email = typed === undefined ? deps.emails.recall() : readerEmailFrom(typed)
    deps.dialogOpen.value = true
    if (!email) return show('confirm', typed === undefined ? undefined : 'auth/invalid-email')

    const mine = ++attempt
    deps.busy.value = true
    if (typed === undefined) show('working')
    try {
      // The signed-out answer of the session route must not land after the sign-in.
      await deps.loadSession()
      const instance = await deps.prepare()
      if (mine !== attempt) return
      if (!instance) return show('confirm', UNAVAILABLE)

      let token: string
      try {
        token = await instance.completeLink(email, link)
      } catch (error) {
        if (mine !== attempt) return
        const code = readerErrorCode(error)
        if (isSpentLinkCode(code)) {
          deps.emails.forget()
          endLink()
          await deps.release()
          if (mine !== attempt) return
          return show('spent', code)
        }
        if (code === 'auth/invalid-email') {
          // Not the address the link was sent to: ask, and keep nothing of the wrong one.
          deps.emails.forget()
          return show('confirm', typed === undefined ? undefined : READER_LINK_WRONG_EMAIL)
        }
        return show('confirm', code ?? UNAVAILABLE)
      }
      // The link is spent: drop the typed email and the link's remains in the address.
      deps.emails.forget()
      endLink()
      if (mine !== attempt) return
      pendingMethod = 'link'
      await exchange(token, mine)
    } finally {
      if (mine === attempt) deps.busy.value = false
    }
  }

  /** The second exchange: the same token, with the name a first-time reader chose. */
  async function submitDisplayName(typed: string): Promise<void> {
    const problem = readerNameProblem(typed)
    if (problem) return show('name', problem === 'empty' ? 'READER_NAME_REQUIRED' : READER_NAME_TOO_LONG)
    await send(cleanReaderName(typed))
  }

  /** Posts the token that is still held once more, after a platform failure. */
  function retry(): Promise<void> {
    return send()
  }

  async function send(displayName?: string): Promise<void> {
    const token = pendingIdToken
    if (!token) return show('choose', READER_SIGN_IN_TIMED_OUT)
    const mine = ++attempt
    deps.busy.value = true
    try {
      await exchange(token, mine, displayName)
    } finally {
      if (mine === attempt) deps.busy.value = false
    }
  }

  /**
   * Posts the Firebase ID token to the website's session route. A first-time
   * reader whose sign-in carries no name is asked for one and the same token is
   * posted again with it. Firebase is released on success or a refusal for
   * good; after a platform failure the token stays, because an emailed link is
   * already spent and cannot produce another.
   */
  async function exchange(idToken: string, mine: number, displayName?: string): Promise<void> {
    const naming = displayName !== undefined
    let answer: ReaderSession
    try {
      answer = await deps.postSession(naming ? { idToken, displayName } : { idToken })
    } catch (error) {
      if (mine !== attempt) return
      const code = readerErrorCode(error) ?? UNAVAILABLE
      if (code === 'READER_NAME_REQUIRED') {
        // Nothing was created. The token and the Firebase instance stay in memory for the prompt.
        pendingIdToken = idToken
        return show('name', naming ? code : undefined)
      }
      if (naming && readerErrorStatus(error) === 400) return show('name', READER_NAME_TOO_LONG)
      if (canBeSentAgain(code)) {
        pendingIdToken = idToken
        return naming ? show('name', code) : show('choose', code, true)
      }

      // Refused for good: nothing of Firebase stays behind. A dialog still open
      // gets a fresh instance for another try.
      const method = pendingMethod
      dropPending()
      await deps.release()
      if (mine !== attempt) return
      if (code === 'READER_TOKEN_INVALID' && method === 'link') {
        // The link is spent and the sign-in it gave is no longer fresh.
        show('spent', READER_LINK_TIMED_OUT)
      } else if (code === 'READER_TOKEN_INVALID' && naming) {
        show('choose', READER_SIGN_IN_TIMED_OUT)
      } else {
        show('choose', code)
      }
      if (deps.dialogOpen.value) void deps.prepare()
      return
    }

    if (mine !== attempt) {
      // The reader gave up while the request was on its way, but the route has
      // set the cookies. End that session at once and ask who is signed in.
      await deps.endSession()
      return
    }
    // Signed in. Closing the dialog releases Firebase and clears what the attempt held.
    deps.session.value = answer
    deps.emails.forget()
    dropPending()
    deps.dialogOpen.value = false
    await deps.release()
  }

  return { open, chooseAgain, abandon, signInWithGoogle, sendLink, completeLink, submitDisplayName, retry }
}
