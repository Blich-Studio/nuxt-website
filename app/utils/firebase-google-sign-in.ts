// The only file that touches the Firebase SDK. It is imported dynamically, so
// the SDK reaches the browser only after a reader chooses Sign in.
import { deleteApp, initializeApp } from 'firebase/app'
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  signInWithPopup,
  signOut,
} from 'firebase/auth'

export interface FirebaseWebConfig {
  apiKey: string
  authDomain: string
  projectId: string
}

export interface GoogleSignIn {
  /**
   * Opens Google's window and resolves with the Firebase ID token, which lives
   * in memory only until the website has exchanged it. Call it directly from a
   * click handler: it calls `signInWithPopup` before anything is awaited.
   */
  signIn: () => Promise<string>
  /** Signs out of Firebase and removes the app. */
  close: () => Promise<void>
}

let instances = 0

/**
 * Creates the Firebase app and auth instance ahead of the click, when the
 * sign-in dialog opens, so the popup resolver can finish its own start-up
 * first and the click can open the window at once. Nothing is kept in browser
 * storage: persistence is in memory and `close` deletes the app.
 */
export function openGoogleSignIn(config: FirebaseWebConfig): GoogleSignIn {
  const app = initializeApp(config, 'reader-sign-in-' + ++instances)
  const auth = initializeAuth(app, {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  })
  const provider = new GoogleAuthProvider()
  return {
    async signIn() {
      const credential = await signInWithPopup(auth, provider)
      return credential.user.getIdToken()
    },
    async close() {
      await signOut(auth).catch(() => undefined)
      await deleteApp(app).catch(() => undefined)
      // The SDK keeps a usage record (no token, no identity) in IndexedDB; drop it too.
      try {
        indexedDB.deleteDatabase('firebase-heartbeat-database')
      } catch {
        // Storage may be unavailable; there is then nothing to remove.
      }
    },
  }
}
