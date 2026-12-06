<script setup lang="ts">
import { COMMENT_MAX_LENGTH } from '~/utils/comment-messages'
import { composerView, postComment } from '~/utils/comment-posting'

// Rendered in the browser only (inside <ClientOnly>). For a signed-in reader it
// is the comment form, or with `parentId` a Reply button and its form; for
// everyone else, where the form would be, a prompt to sign in.
// Note: the text being written is kept in this component's memory only. If the
// session ends while writing, the text stays and the button asks to sign in.
const props = defineProps<{
  section: 'articles' | 'projects'
  targetId: string
  /** Set for a reply form: the top-level comment it answers. */
  parentId?: string
  /** Reply forms only: whether this one is the open one. */
  open?: boolean
  /** Reads the anonymous list again after a post. */
  reload: (kind: 'comment' | 'reply') => Promise<void>
}>()
const emit = defineEmits<{ open: []; close: [] }>()

const { session, reader, available, load, reload: recheckSession, openSignIn } = useReader()
const router = useRouter()
const uid = useId()
const text = ref('')
const sending = ref(false)
const message = ref('')
const failed = ref(false)
const signedOutNotice = ref(false)
/** The session route has answered, or failed, at least once. */
const asked = ref(false)
const field = ref<HTMLTextAreaElement>()

const isReply = computed(() => !!props.parentId)
const view = computed(() => composerView({
  asked: asked.value,
  sessionKnown: !!session.value,
  signInOffered: available.value,
  signedIn: !!reader.value,
  hasText: !!text.value,
}))
// A reply form also needs to be the open one; it has no prompt or notes of its own.
const showForm = computed(() => view.value === 'form' && (!isReply.value || !!props.open))

async function submit() {
  if (sending.value || !reader.value) return
  sending.value = true
  message.value = ''
  failed.value = false
  signedOutNotice.value = false
  const outcome = await postComment({
    post: body => $fetch(`/api/reader/comments/${props.section}/${props.targetId}`, { method: 'POST', body }),
    reloadList: props.reload,
    recheckSession,
  }, { content: text.value, parentId: props.parentId })
  sending.value = false
  if (!outcome.ok) {
    failed.value = true
    signedOutNotice.value = outcome.signedOut
    message.value = outcome.message
    return
  }
  text.value = ''
  const posted = isReply.value ? 'Your reply is posted.' : 'Your comment is posted.'
  message.value = outcome.listStale ? posted + ' Reload the page to see it.' : isReply.value ? '' : posted
  if (isReply.value) emit('close')
}

/**
 * Opens the sign-in dialog. From the main form it first marks the comments as
 * the place to come back to; a reply form leaves the address, and the page, where they are.
 */
async function signIn() {
  const current = router.currentRoute.value
  if (!isReply.value && current.hash !== '#comments') {
    await router.replace({ path: current.path, query: current.query, hash: '#comments' }).catch(() => undefined)
  }
  openSignIn()
}

// Signed in again: the notice about the ended session has done its job.
watch(reader, value => {
  if (value && signedOutNotice.value) {
    signedOutNotice.value = false
    failed.value = false
    message.value = ''
  }
})
watch(() => props.open, async value => {
  if (!value) {
    // A closed reply form takes its error with it; "posted, reload to see it" stays.
    if (failed.value) {
      message.value = ''
      failed.value = false
      signedOutNotice.value = false
    }
    return
  }
  await nextTick()
  field.value?.focus()
})

// A reader may sign in or out in another tab (an emailed link opens one): ask
// again whenever this tab is shown. One listener per page, on the main form.
function onVisible() {
  if (document.visibilityState === 'visible') void recheckSession()
}
onMounted(async () => {
  if (!isReply.value) document.addEventListener('visibilitychange', onVisible)
  await load()
  asked.value = true
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))
</script>
<template>
  <div class="comment-composer" :class="{ 'comment-composer-reply': isReply }">
    <button
      v-if="isReply && !open && reader"
      type="button"
      class="quiet-button comment-reply-button"
      @click="emit('open')"
    >
      Reply
    </button>
    <form v-if="showForm" class="comment-form" @submit.prevent="submit">
      <label :for="uid">{{ isReply ? 'Your reply' : 'Your comment' }}</label>
      <textarea
        :id="uid"
        ref="field"
        v-model="text"
        required
        :maxlength="COMMENT_MAX_LENGTH"
        :rows="isReply ? 3 : 5"
        :aria-describedby="message ? uid + '-message' : undefined"
      />
      <p v-if="reader" class="comment-as">Posting as {{ reader.displayName }}. Comments are public.</p>
      <div class="hero-actions">
        <button v-if="reader" type="submit" class="studio-button" :disabled="sending">
          {{ sending ? 'Posting…' : isReply ? 'Post reply' : 'Post comment' }}
        </button>
        <button
          v-else-if="available && session"
          type="button"
          class="studio-button"
          aria-haspopup="dialog"
          @click="signIn"
        >
          Sign in to post
        </button>
        <button v-if="isReply" type="button" class="quiet-button" @click="emit('close')">Cancel</button>
      </div>
    </form>
    <template v-else-if="!isReply">
      <p v-if="view === 'unknown'" class="comment-note">We couldn’t check whether you’re signed in. Reload the page to comment.</p>
      <div v-else-if="view === 'sign-in'" class="comment-sign-in">
        <p>Sign in to join the discussion.</p>
        <button type="button" class="studio-button" aria-haspopup="dialog" @click="signIn">Sign in to comment</button>
      </div>
      <p v-else-if="view === 'unavailable'" class="comment-note">Commenting is not available right now.</p>
    </template>
    <p v-if="message" :id="uid + '-message'" class="comment-message" :role="failed ? 'alert' : 'status'">{{ message }}</p>
  </div>
</template>
