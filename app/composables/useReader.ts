import type { ReaderSession } from '~/types/reader'
import type { FirebaseWebConfig, GoogleSignIn } from '~/utils/firebase-google-sign-in'
import { readerErrorCode, readerSignInMessage } from '~/utils/reader-messages'

type GoogleSignInModule = typeof import('~/utils/firebase-google-sign-in')
let signInModule: Promise<GoogleSignInModule> | undefined
// The Firebase instance of the open dialog: created when it opens, reused by the
// click, closed when the exchange finishes or the dialog closes.
let google: GoogleSignIn | undefined
let googleReady: Promise<GoogleSignIn | undefined> | undefined
let loaded: Promise<void> | undefined

/**
 * Who is signed in, for browser code. The state is filled in the browser after
 * load from the website's reader-session route and is never set on the server,
 * so rendered pages are the same for everyone. `null` means "not asked yet".
 */
export function useReader() {
  const session = useState<ReaderSession | null>('reader-session', () => null)
  const dialogOpen = useState<boolean>('reader-sign-in-dialog', () => false)
  const { data: catalog } = useCatalog()
  const config = useRuntimeConfig().public

  const firebaseConfig = computed<FirebaseWebConfig | null>(() => {
    const { firebaseApiKey: apiKey, firebaseAuthDomain: authDomain, firebaseProjectId: projectId } = config
    return apiKey && authDomain && projectId ? { apiKey, authDomain, projectId } : null
  })
  /** The published privacy record: its introduction is the notice in the dialog. */
  const privacy = computed(() => catalog.value?.pages.find(page => page.slug === 'privacy'))
  /** Sign-in is offered only when it is configured and the privacy notice exists. */
  const available = computed(() => !!firebaseConfig.value && !!privacy.value?.introduction)
  const reader = computed(() => session.value?.signedIn ? session.value.reader : null)

  function load(): Promise<void> {
    if (!import.meta.client) return Promise.resolve()
    if (loaded) return loaded
    const request: Promise<void> = $fetch<ReaderSession>('/api/reader/session')
      .then(value => { session.value = value })
      // A failed answer says nothing about the reader: keep what is known and ask again next time.
      .catch(() => { if (loaded === request) loaded = undefined })
    loaded = request
    return request
  }

  /** Fetches the sign-in code and creates the Firebase instance ahead of the click. */
  function prepareSignIn(): Promise<GoogleSignIn | undefined> {
    const firebase = firebaseConfig.value
    if (!firebase) return Promise.resolve(undefined)
    signInModule ??= import('~/utils/firebase-google-sign-in')
    const ready = googleReady ??= signInModule
      .then(module => {
        if (googleReady !== ready) return undefined
        google = module.openGoogleSignIn(firebase)
        return google
      })
      .catch(() => {
        signInModule = undefined
        if (googleReady === ready) googleReady = undefined
        return undefined
      })
    return ready
  }

  /** Signs out of Firebase and deletes the app. */
  async function releaseSignIn(): Promise<void> {
    const instance = google
    google = undefined
    googleReady = undefined
    await instance?.close()
  }

  function openSignIn() {
    if (!available.value) return
    dialogOpen.value = true
    void prepareSignIn()
  }

  /** Returns nothing on success or a cancelled window, otherwise the text to show. */
  function signInWithGoogle(): Promise<string | undefined> {
    // Note: when the instance is ready, the Google window is opened here, before
    // anything is awaited. Only a press that beats the code's arrival waits first,
    // and a browser may then block the window; the reader presses again.
    const idToken = google ? google.signIn() : prepareSignIn().then(instance => {
      if (!instance) throw new Error('sign-in code unavailable')
      return instance.signIn()
    })
    return finishSignIn(idToken)
  }

  async function finishSignIn(pending: Promise<string>): Promise<string | undefined> {
    let idToken: string
    try {
      idToken = await pending
    } catch (error) {
      // The window was blocked or closed: the instance stays for the next press.
      return readerSignInMessage(readerErrorCode(error))
    }
    try {
      session.value = await $fetch<ReaderSession>('/api/reader/session', { method: 'POST', body: { idToken } })
      dialogOpen.value = false
      return undefined
    } catch (error) {
      return readerSignInMessage(readerErrorCode(error))
    } finally {
      // The exchange answered: nothing of Firebase stays behind. A dialog still
      // open gets a fresh instance for another try.
      await releaseSignIn()
      if (dialogOpen.value) void prepareSignIn()
    }
  }

  async function signOut(): Promise<void> {
    await $fetch('/api/reader/session', { method: 'DELETE' }).catch(() => undefined)
    // Ask again instead of assuming: if the request never left, the reader is still signed in.
    loaded = undefined
    await load()
  }

  return { session, reader, available, privacy, dialogOpen, load, openSignIn, releaseSignIn, signInWithGoogle, signOut }
}
