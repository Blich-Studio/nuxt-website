import type { ReaderSession } from '~/types/reader'
import type { FirebaseWebConfig, ReaderSignIn } from '~/utils/firebase-reader-sign-in'
import {
  createReaderSignInFlow,
  type ReaderSignInFlow,
  type ReaderSignInNotice,
  type ReaderSignInView,
} from '~/utils/reader-sign-in-flow'
import {
  addressAfterSignInLink,
  forgetSignInEmail,
  isReaderSignInLink,
  recallSignInEmail,
  rememberSignInEmail,
} from '~/utils/reader-sign-in-link'

type SignInModule = typeof import('~/utils/firebase-reader-sign-in')
let signInModule: Promise<SignInModule> | undefined
// The Firebase instance of the open dialog: created when it opens (or when a
// link address is opened), reused by the click, closed when the exchange
// succeeds or refuses for good, or the dialog closes.
let firebase: ReaderSignIn | undefined
let firebaseReady: Promise<ReaderSignIn | undefined> | undefined
let loaded: Promise<void> | undefined
// One flow for the page: it holds what a sign-in in progress keeps in memory.
let flow: ReaderSignInFlow | undefined

/**
 * Who is signed in, for browser code. The state is filled in the browser after
 * load from the website's reader-session route and is never set on the server,
 * so rendered pages are the same for everyone. `null` means "not asked yet".
 */
export function useReader() {
  const session = useState<ReaderSession | null>('reader-session', () => null)
  const dialogOpen = useState<boolean>('reader-sign-in-dialog', () => false)
  const view = useState<ReaderSignInView>('reader-sign-in-view', () => 'choose')
  const notice = useState<ReaderSignInNotice | null>('reader-sign-in-notice', () => null)
  const busy = useState<boolean>('reader-sign-in-busy', () => false)
  const { data: catalog } = useCatalog()
  const config = useRuntimeConfig().public
  const router = useRouter()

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

  /** Asks the session route again, for example when the tab is shown again or a post was refused. */
  function reload(): Promise<void> {
    loaded = undefined
    return load()
  }

  /** Fetches the sign-in code and creates the Firebase instance ahead of the click. */
  function prepareSignIn(): Promise<ReaderSignIn | undefined> {
    const webConfig = firebaseConfig.value
    if (!webConfig) return Promise.resolve(undefined)
    signInModule ??= import('~/utils/firebase-reader-sign-in')
    const ready = firebaseReady ??= signInModule
      .then(module => {
        if (firebaseReady !== ready) return undefined
        firebase = module.openReaderSignIn(webConfig)
        return firebase
      })
      .catch(() => {
        signInModule = undefined
        if (firebaseReady === ready) firebaseReady = undefined
        return undefined
      })
    return ready
  }

  /** Signs out of Firebase and deletes the app. */
  async function releaseSignIn(): Promise<void> {
    const instance = firebase
    firebase = undefined
    firebaseReady = undefined
    await instance?.close()
  }

  async function signOut(): Promise<void> {
    await $fetch('/api/reader/session', { method: 'DELETE' }).catch(() => undefined)
    // A link asked for before signing out is not waited for any longer.
    forgetSignInEmail()
    // Ask again instead of assuming: if the request never left, the reader is still signed in.
    loaded = undefined
    await load()
  }

  /** Removes what Firebase added to the address; a link asked from the comments ends there. */
  function clearLinkFromAddress(): void {
    const current = router.currentRoute.value
    if (!isReaderSignInLink(current.query)) return
    void router.replace(addressAfterSignInLink(current))
  }

  // Note: the steps themselves live in `reader-sign-in-flow.ts`, where they are
  // tested without a browser. This is only the wiring to the page.
  const createFlow = (): ReaderSignInFlow => createReaderSignInFlow({
    view,
    notice,
    busy,
    dialogOpen,
    session,
    available: () => import.meta.client && available.value,
    ready: () => firebase,
    prepare: prepareSignIn,
    release: releaseSignIn,
    postSession: body => $fetch<ReaderSession>('/api/reader/session', { method: 'POST', body }),
    loadSession: load,
    endSession: signOut,
    emails: {
      remember: email => rememberSignInEmail(email),
      recall: () => recallSignInEmail(),
      forget: () => forgetSignInEmail(),
    },
    address: { href: () => window.location.href, clearLink: clearLinkFromAddress },
  })
  // Never shared between requests on the server, where no sign-in step runs.
  const steps = import.meta.client ? (flow ??= createFlow()) : createFlow()

  return {
    session,
    reader,
    available,
    privacy,
    dialogOpen,
    view,
    notice,
    busy,
    load,
    reload,
    openSignIn: steps.open,
    chooseAgain: steps.chooseAgain,
    abandonSignIn: steps.abandon,
    signInWithGoogle: steps.signInWithGoogle,
    sendSignInLink: steps.sendLink,
    completeLinkSignIn: steps.completeLink,
    submitDisplayName: steps.submitDisplayName,
    retrySignIn: steps.retry,
    signOut,
  }
}
