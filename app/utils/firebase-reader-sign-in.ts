// The only file that touches the Firebase SDK. It is imported dynamically, so
// the SDK reaches the browser only after a reader starts a sign-in or opens an
// emailed sign-in link.
import { deleteApp, initializeApp } from 'firebase/app'
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
} from 'firebase/auth'

export interface FirebaseWebConfig {
  apiKey: string
  authDomain: string
  projectId: string
}

export interface ReaderSignIn {
  /**
   * Opens Google's window and resolves with the Firebase ID token, which lives
   * in memory only until the website has exchanged it. Call it directly from a
   * click handler: it calls `signInWithPopup` before anything is awaited.
   */
  signInWithGoogle: () => Promise<string>
  /**
   * Asks Firebase to email a sign-in link that returns to `continueUrl`.
   * Firebase sends the email; the platform sends none.
   */
  sendLink: (email: string, continueUrl: string) => Promise<void>
  /**
   * Completes a sign-in from the address an emailed link landed on and resolves
   * with the Firebase ID token, held in memory only.
   */
  completeLink: (email: string, link: string) => Promise<string>
  /** Signs out of Firebase and removes the app. */
  close: () => Promise<void>
}

let instances = 0

/**
 * Creates the Firebase app and auth instance ahead of the click, when the
 * sign-in dialog opens, so the popup resolver can finish its own start-up
 * first and the click can open the window at once. No token or identity is
 * kept in browser storage: persistence is in memory and `close` deletes the app.
 */
export function openReaderSignIn(config: FirebaseWebConfig): ReaderSignIn {
  const app = initializeApp(config, 'reader-sign-in-' + ++instances)
  const auth = initializeAuth(app, {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  })
  const provider = new GoogleAuthProvider()
  return {
    async signInWithGoogle() {
      const credential = await signInWithPopup(auth, provider)
      return credential.user.getIdToken()
    },
    async sendLink(email, continueUrl) {
      await sendSignInLinkToEmail(auth, email, { url: continueUrl, handleCodeInApp: true })
    },
    async completeLink(email, link) {
      const credential = await signInWithEmailLink(auth, email, link)
      return credential.user.getIdToken()
    },
    async close() {
      await signOut(auth).catch(() => undefined)
      await deleteApp(app).catch(() => undefined)
      // The SDK keeps a usage record (no token, no identity) in the IndexedDB
      // database "firebase-heartbeat-database". Leave it alone: deleting it
      // while another tab, or the SDK in this tab, still has it open leaves
      // the deletion pending, and every later Firebase request in this
      // browser then waits on it until it fails with a network error.
    },
  }
}
