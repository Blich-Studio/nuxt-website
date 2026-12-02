<script setup lang="ts">
import { isReaderSignInLink, READER_EMAIL_MAX_LENGTH, recallSignInEmail } from '~/utils/reader-sign-in-link'
import { READER_NAME_MAX_RAW_LENGTH } from '~/utils/reader-name'

const {
  dialogOpen,
  privacy,
  view,
  notice,
  busy,
  abandonSignIn,
  chooseAgain,
  completeLinkSignIn,
  retrySignIn,
  sendSignInLink,
  signInWithGoogle,
  submitDisplayName,
} = useReader()
const route = useRoute()
const dialog = ref<HTMLElement>()
const email = ref('')
// Note: the name starts empty and is never filled in for the reader, least of all from their email.
const displayName = ref('')
let previousFocus: HTMLElement | null = null

const titles: Record<typeof view.value, string> = {
  choose: 'Sign in',
  sent: 'Check your email',
  confirm: 'Confirm your email',
  name: 'Choose your name',
  spent: 'This link can’t be used',
  working: 'Signing you in',
}

function close(): void {
  if (!busy.value || view.value === 'working') dialogOpen.value = false
}
// Each view puts the reader where they act next: its field, or its first action.
async function focusView(): Promise<void> {
  await nextTick()
  const target = dialog.value?.querySelector<HTMLElement>('[data-autofocus]')
    ?? dialog.value?.querySelector<HTMLElement>('.reader-dialog-close')
  target?.focus()
}
function focusEmail(): void {
  dialog.value?.querySelector<HTMLElement>('#reader-sign-in-email')?.focus()
}
watch(dialogOpen, visible => {
  if (visible) {
    email.value = ''
    displayName.value = ''
    previousFocus = document.activeElement as HTMLElement | null
    void focusView()
  } else {
    previousFocus?.focus()
    previousFocus = null
    email.value = ''
    displayName.value = ''
    // Closing the dialog signs out of Firebase, deletes its app and drops a waiting sign-in.
    abandonSignIn()
  }
})
watch(view, () => { if (dialogOpen.value) void focusView() })
// Note: this component is mounted on every page, in the browser only. A page
// opened from an emailed sign-in link is recognised here from its address
// alone; only then is the sign-in code (and with it the Firebase SDK) fetched.
onMounted(() => {
  if (isReaderSignInLink(route.query)) void completeLinkSignIn()
  // Reading the waiting email drops it once it is a day old; no sign-in code is needed for that.
  else recallSignInEmail()
})
// Note: the path, not the full address: removing a spent link from the query keeps the dialog open.
watch(() => route.path, () => { dialogOpen.value = false })

function handleKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (event.key !== 'Tab') return
  const controls = dialog.value?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled)')
  if (!controls?.length) return
  const first = controls[0]!
  const last = controls[controls.length - 1]!
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

// Note: the Google window must open straight from this click. The Firebase
// instance was created when the dialog opened, so `signInWithGoogle` calls the
// popup before its first await; only a press before the sign-in code has
// arrived waits, and may be blocked.
function continueWithGoogle(): void {
  if (!busy.value) void signInWithGoogle()
}
function sendLink(): void {
  if (!busy.value) void sendSignInLink(email.value)
}
function confirmEmail(): void {
  if (!busy.value) void completeLinkSignIn(email.value)
}
function saveName(): void {
  if (!busy.value) void submitDisplayName(displayName.value)
}
function tryAgain(): void {
  if (!busy.value) void retrySignIn()
}
function newLink(): void {
  email.value = ''
  chooseAgain()
}
</script>
<template>
  <div v-if="dialogOpen && privacy" class="reader-overlay" @click.self="close">
    <div
      ref="dialog"
      class="reader-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-sign-in-title"
      :aria-describedby="view === 'choose' ? 'reader-sign-in-notice' : 'reader-sign-in-lead'"
      @keydown="handleKey"
    >
      <button type="button" class="reader-dialog-close" aria-label="Close sign in" :disabled="busy && view !== 'working'" @click="close">
        <span aria-hidden="true">✕</span>
      </button>
      <h2 id="reader-sign-in-title">{{ titles[view] }}</h2>

      <template v-if="view === 'choose'">
        <button type="button" class="studio-button reader-dialog-action" data-autofocus :disabled="busy" @click="continueWithGoogle">
          Continue with Google
          <span aria-hidden="true">→</span>
        </button>
        <p class="reader-dialog-or" aria-hidden="true">or</p>
        <form class="reader-dialog-form" novalidate @submit.prevent="sendLink">
          <label for="reader-sign-in-email">Email</label>
          <input
            id="reader-sign-in-email"
            v-model="email"
            type="email"
            autocomplete="email"
            inputmode="email"
            required
            :maxlength="READER_EMAIL_MAX_LENGTH"
            aria-describedby="reader-sign-in-email-note"
          />
          <p id="reader-sign-in-email-note" class="reader-dialog-hint">No password. We’ll email you a link that signs you in.</p>
          <button type="submit" class="reader-dialog-secondary reader-dialog-action" :disabled="busy">Email me a sign-in link</button>
        </form>
        <div v-if="notice" class="reader-dialog-message" role="alert">
          <p>{{ notice.text }}</p>
          <button v-if="notice.offerLink" type="button" class="quiet-button" @click="focusEmail">Sign in with an emailed link</button>
          <button v-if="notice.retry" type="button" class="quiet-button" :disabled="busy" @click="tryAgain">Try again</button>
        </div>
        <p id="reader-sign-in-notice" class="reader-dialog-notice">{{ privacy.introduction }}</p>
        <NuxtLink class="text-link" to="/privacy">Privacy</NuxtLink>
      </template>

      <template v-else-if="view === 'sent'">
        <p id="reader-sign-in-lead" class="reader-dialog-lead">
          If that address can receive mail, a sign-in link is on its way. Open it to finish signing in.
        </p>
        <p class="reader-dialog-hint">It can take a minute. If it doesn’t arrive, check your spam folder.</p>
        <button type="button" class="quiet-button" data-autofocus @click="newLink">Use a different address</button>
      </template>

      <template v-else-if="view === 'confirm'">
        <p id="reader-sign-in-lead" class="reader-dialog-lead">
          To finish signing in, enter the email address this link was sent to.
        </p>
        <form class="reader-dialog-form" novalidate @submit.prevent="confirmEmail">
          <label for="reader-sign-in-email">Email</label>
          <input
            id="reader-sign-in-email"
            v-model="email"
            type="email"
            autocomplete="email"
            inputmode="email"
            required
            data-autofocus
            :maxlength="READER_EMAIL_MAX_LENGTH"
          />
          <button type="submit" class="studio-button reader-dialog-action" :disabled="busy">
            Continue
            <span aria-hidden="true">→</span>
          </button>
        </form>
        <div v-if="notice" class="reader-dialog-message" role="alert"><p>{{ notice.text }}</p></div>
      </template>

      <template v-else-if="view === 'name'">
        <p id="reader-sign-in-lead" class="reader-dialog-lead">
          This is the name shown with your comments. We ask once, and it can’t be changed on the site afterwards.
        </p>
        <form class="reader-dialog-form" novalidate @submit.prevent="saveName">
          <label for="reader-sign-in-name">Display name</label>
          <input
            id="reader-sign-in-name"
            v-model="displayName"
            type="text"
            autocomplete="off"
            autocapitalize="words"
            spellcheck="false"
            required
            data-autofocus
            :maxlength="READER_NAME_MAX_RAW_LENGTH"
            aria-describedby="reader-sign-in-name-note"
          />
          <p id="reader-sign-in-name-note" class="reader-dialog-hint">Up to 100 characters.</p>
          <button type="submit" class="studio-button reader-dialog-action" :disabled="busy">
            Finish signing in
            <span aria-hidden="true">→</span>
          </button>
        </form>
        <div v-if="notice" class="reader-dialog-message" role="alert"><p>{{ notice.text }}</p></div>
      </template>

      <template v-else-if="view === 'spent'">
        <p id="reader-sign-in-lead" class="reader-dialog-lead" role="alert">
          {{ notice?.text || 'This sign-in link has already been used or has expired.' }}
        </p>
        <button type="button" class="studio-button reader-dialog-action" data-autofocus @click="newLink">
          Send a new link
          <span aria-hidden="true">→</span>
        </button>
      </template>

      <p v-else id="reader-sign-in-lead" class="reader-dialog-lead" role="status">One moment…</p>
    </div>
  </div>
</template>
<style scoped>
/* The site header is z-index 50 and the skip link 100; the dialog sits above both. */
.reader-overlay {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgb(0 0 0 / 0.65);
}
.reader-dialog {
  position: relative;
  width: 100%;
  max-width: 26rem;
  max-height: calc(100dvh - 2rem);
  overflow-y: auto;
  padding: 2rem;
  background: var(--card);
  color: var(--card-foreground);
  border: 1px solid var(--border);
  border-top: 3px solid var(--primary);
}
.reader-dialog h2 { margin: 0 2.5rem 1.5rem 0; font-size: 1.5rem; }
.reader-dialog-close {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  width: 44px;
  height: 44px;
  border: 0;
  background: none;
  color: var(--muted-foreground);
  font-size: 1.1rem;
}
.reader-dialog-close:hover { color: var(--foreground); }
.reader-dialog-action { width: 100%; }
.reader-dialog-action:disabled { opacity: 0.6; cursor: wait; }
.reader-dialog-or {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin: 1.25rem 0;
  color: var(--muted-foreground);
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
}
.reader-dialog-or::before, .reader-dialog-or::after { content: ''; flex: 1; border-top: 1px solid var(--border); }
.reader-dialog-form { display: grid; gap: 0.5rem; }
.reader-dialog-form label { font-size: 0.9rem; font-weight: 600; }
.reader-dialog-form input {
  width: 100%;
  min-height: 48px;
  padding: 0.6rem 0.75rem;
  background: var(--background);
  color: inherit;
  border: 1px solid var(--input, var(--border));
  /* Note: 16px keeps mobile browsers from zooming the page when the field is focused. */
  font-size: 1rem;
}
.reader-dialog-form input:focus-visible { outline-offset: 2px; }
.reader-dialog-form .reader-dialog-action { margin-top: 0.5rem; }
.reader-dialog-secondary {
  min-height: 48px;
  padding: 0.95rem 1.25rem;
  background: transparent;
  color: var(--primary);
  border: 1px solid var(--primary);
  font-weight: 600;
  line-height: 1.4;
}
.reader-dialog-secondary:hover:not(:disabled) { background: var(--primary); color: var(--primary-foreground); }
.reader-dialog-lead { margin: 0 0 1.25rem; line-height: 1.6; overflow-wrap: anywhere; }
.reader-dialog-hint { margin: 0; color: var(--muted-foreground); font-size: 0.85rem; line-height: 1.5; }
.reader-dialog-hint + .quiet-button { margin-top: 1rem; }
.reader-dialog-message { margin: 1rem 0 0; color: var(--destructive, #ff8f7a); font-size: 0.9rem; line-height: 1.5; }
.reader-dialog-message p { margin: 0; }
.reader-dialog-message .quiet-button { color: var(--foreground); min-height: 44px; }
.reader-dialog-notice { margin: 1.5rem 0 0.5rem; color: var(--muted-foreground); font-size: 0.85rem; line-height: 1.6; }
</style>
