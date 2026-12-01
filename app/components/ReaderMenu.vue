<script setup lang="ts">
// Rendered in the browser only (inside <ClientOnly>), so server-rendered pages
// are the same for everyone, signed in or not.
const { session, reader, available, load, openSignIn, signOut } = useReader()
const open = ref(false)
const leaving = ref(false)
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const avatarFailed = ref(false)
const avatar = computed(() => avatarFailed.value ? undefined : editorialMedia(reader.value?.avatarUrl))
watch(() => reader.value?.avatarUrl, () => { avatarFailed.value = false })
// While the answer is unknown (the session route failed), ask again on each navigation.
const route = useRoute()
watch(() => route.fullPath, () => { if (!session.value) void load() })

function closeOnOutside(event: Event) {
  if (open.value && !root.value?.contains(event.target as Node)) open.value = false
}
function closeOnEscape(event: KeyboardEvent) {
  if (!open.value) return
  event.stopPropagation()
  open.value = false
  trigger.value?.focus()
}
async function leave() {
  leaving.value = true
  try {
    await signOut()
  } finally {
    leaving.value = false
    open.value = false
  }
}
onMounted(() => {
  void load()
  document.addEventListener('click', closeOnOutside)
})
onBeforeUnmount(() => document.removeEventListener('click', closeOnOutside))
</script>
<template>
  <div v-if="reader" ref="root" class="reader-menu" @keydown.esc="closeOnEscape">
    <button
      ref="trigger"
      type="button"
      class="reader-trigger"
      :aria-expanded="open"
      aria-controls="reader-menu-panel"
      :aria-label="'Signed in as ' + reader.displayName"
      @click="open = !open"
    >
      <img
        v-if="avatar"
        class="reader-avatar"
        :src="avatar"
        alt=""
        width="28"
        height="28"
        referrerpolicy="no-referrer"
        @error="avatarFailed = true"
      />
      <span v-else class="reader-avatar reader-initial" aria-hidden="true">{{ Array.from(reader.displayName)[0] }}</span>
      <span class="reader-name">{{ reader.displayName }}</span>
    </button>
    <div v-if="open" id="reader-menu-panel" class="reader-panel">
      <p class="reader-panel-name">{{ reader.displayName }}</p>
      <button type="button" class="quiet-button" :disabled="leaving" @click="leave">Sign out</button>
    </div>
  </div>
  <button
    v-else-if="available && session"
    type="button"
    class="nav-sign-in"
    aria-haspopup="dialog"
    @click="openSignIn"
  >
    Sign in
  </button>
</template>
<style scoped>
.reader-menu { position: relative; }
.reader-trigger {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 44px;
  padding: 0.25rem 0;
  border: 0;
  background: none;
  color: var(--foreground);
  font: inherit;
  font-size: 0.9rem;
}
.reader-trigger:hover .reader-name { color: var(--primary); }
.reader-avatar {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1px solid var(--border);
  object-fit: cover;
}
.reader-initial {
  display: grid;
  place-items: center;
  background: var(--card);
  font-size: 0.8rem;
  font-weight: 600;
  text-transform: uppercase;
}
.reader-name {
  max-width: 11rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.reader-panel {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  min-width: 12rem;
  max-width: min(18rem, calc(100vw - 2rem));
  padding: 1rem;
  background: var(--card);
  border: 1px solid var(--border);
  border-top: 3px solid var(--primary);
}
.reader-panel-name { margin: 0 0 0.5rem; font-weight: 600; overflow-wrap: anywhere; }
.nav-sign-in {
  min-height: 44px;
  padding: 0.5rem 1rem;
  border: 1px solid var(--primary);
  background: transparent;
  color: var(--primary);
  font: inherit;
  font-size: 0.9rem;
  font-weight: 600;
  white-space: nowrap;
}
.nav-sign-in:hover { background: var(--primary); color: var(--primary-foreground); }
@media (max-width: 800px) {
  .reader-name { max-width: 7rem; }
}
@media (max-width: 420px) {
  .reader-name { max-width: 4.5rem; }
  .nav-sign-in { padding-inline: 0.75rem; }
}
</style>
