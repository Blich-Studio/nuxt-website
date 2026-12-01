<script setup lang="ts">
const { dialogOpen, privacy, releaseSignIn, signInWithGoogle } = useReader()
const route = useRoute()
const dialog = ref<HTMLElement>()
const working = ref(false)
const message = ref<string>()
let previousFocus: HTMLElement | null = null

function close() {
  if (!working.value) dialogOpen.value = false
}
watch(dialogOpen, async visible => {
  if (visible) {
    message.value = undefined
    previousFocus = document.activeElement as HTMLElement | null
    await nextTick()
    dialog.value?.querySelector<HTMLElement>('.google-button')?.focus()
  } else {
    previousFocus?.focus()
    previousFocus = null
    // Closing the dialog signs out of Firebase and deletes its app.
    void releaseSignIn()
  }
})
watch(() => route.fullPath, () => { dialogOpen.value = false })

function handleKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (event.key !== 'Tab') return
  const controls = dialog.value?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')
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
async function continueWithGoogle() {
  if (working.value) return
  working.value = true
  message.value = undefined
  const outcome = signInWithGoogle()
  try {
    message.value = await outcome
  } finally {
    working.value = false
  }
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
      aria-describedby="reader-sign-in-notice"
      @keydown="handleKey"
    >
      <button type="button" class="reader-dialog-close" aria-label="Close sign in" :disabled="working" @click="close">
        <span aria-hidden="true">✕</span>
      </button>
      <h2 id="reader-sign-in-title">Sign in</h2>
      <button type="button" class="studio-button google-button" :disabled="working" @click="continueWithGoogle">
        Continue with Google
        <span aria-hidden="true">→</span>
      </button>
      <p v-if="message" class="reader-dialog-message" role="alert">{{ message }}</p>
      <p id="reader-sign-in-notice" class="reader-dialog-notice">{{ privacy.introduction }}</p>
      <NuxtLink class="text-link" to="/privacy">Privacy</NuxtLink>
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
.google-button { width: 100%; }
.google-button:disabled { opacity: 0.6; cursor: wait; }
.reader-dialog-message { margin: 1rem 0 0; color: var(--destructive, #ff8f7a); font-size: 0.9rem; }
.reader-dialog-notice { margin: 1.5rem 0 0.5rem; color: var(--muted-foreground); font-size: 0.85rem; line-height: 1.6; }
</style>
