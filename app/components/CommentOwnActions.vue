<script setup lang="ts">
import { COMMENT_MAX_LENGTH } from '~/utils/comment-messages'
import { deleteComment, deleteQuestion, editComment } from '~/utils/comment-posting'

// Rendered in the browser only (inside <ClientOnly>): Edit and Delete under a
// comment the signed-in reader wrote. "Mine" is the signed-in reader's id equal
// to the author id of the anonymous list; the gateway decides again on every
// request, from the session alone.
// Note: the text being edited is kept in this component's memory only. If the
// session ends while editing, the text stays and the button asks to sign in.
const props = defineProps<{
  commentId: string
  authorId: string
  /** The text as the page shows it now. */
  content: string
  /** A top-level comment with replies: deleting it deletes them too. */
  hasReplies: boolean
  /** Reads the anonymous list again after a change. */
  reload: () => Promise<void>
  /**
   * The comment is gone from the page: deleted now, or found to be no longer there.
   * Note: a function, not an event. By then the reread list has usually removed
   * this component, and a removed component's events are not delivered.
   */
  announceRemoval: (message: string) => void
  /** Says something in the thread's status line and moves focus there; the comment stays. A function for the same reason. */
  announce: (message: string) => void
}>()
/** While true, the edit field stands where the comment's text was. */
const editing = defineModel<boolean>('editing', { default: false })
const emit = defineEmits<{
  /** The new text is stored. */
  saved: [content: string]
}>()

const { session, reader, available, reload: recheckSession, openSignIn } = useReader()
const uid = useId()
const text = ref('')
const confirming = ref(false)
const sending = ref(false)
const message = ref('')
const signedOutNotice = ref(false)
const field = ref<HTMLTextAreaElement>()
const editButton = ref<HTMLButtonElement>()
const deleteButton = ref<HTMLButtonElement>()
const cancelDeleteButton = ref<HTMLButtonElement>()

const mine = computed(() => reader.value?.id === props.authorId)
// A reader signed out in the middle of a change keeps what they were doing.
const shown = computed(() => mine.value || editing.value || confirming.value)
const question = computed(() => deleteQuestion(props.hasReplies))
const route = computed(() => '/api/reader/comments/' + props.commentId)

function focus(target: Ref<HTMLElement | undefined>) {
  void nextTick(() => target.value?.focus())
}
function clearMessage() {
  message.value = ''
  signedOutNotice.value = false
}

function startEdit() {
  clearMessage()
  text.value = props.content
  editing.value = true
  focus(field)
}
function cancelEdit() {
  clearMessage()
  editing.value = false
  focus(editButton)
}
async function save() {
  if (sending.value || !mine.value) return
  sending.value = true
  clearMessage()
  const outcome = await editComment({
    patch: body => $fetch(route.value, { method: 'PATCH', body }),
    reloadList: props.reload,
    recheckSession,
  }, { content: text.value })
  sending.value = false
  if (outcome.ok) {
    emit('saved', text.value.trim())
    editing.value = false
    // The list could not be read again: it is gone from the page, and this component with it.
    if (outcome.listStale) props.announce('Your changes are saved. Reload the page to see them.')
    else focus(editButton)
    return
  }
  if (outcome.gone) {
    editing.value = false
    props.announceRemoval(outcome.message)
    return
  }
  signedOutNotice.value = outcome.signedOut
  message.value = outcome.message
  // The Save button gives way to "Sign in to save": keep focus in the form.
  if (outcome.signedOut) focus(field)
}

function startDelete() {
  clearMessage()
  confirming.value = true
  focus(cancelDeleteButton)
}
function cancelDelete() {
  clearMessage()
  confirming.value = false
  focus(deleteButton)
}
async function remove() {
  if (sending.value || !mine.value) return
  sending.value = true
  clearMessage()
  const outcome = await deleteComment({
    remove: () => $fetch(route.value, { method: 'DELETE' }),
    reloadList: props.reload,
    recheckSession,
  })
  sending.value = false
  if (outcome.ok || outcome.gone) {
    confirming.value = false
    const done = props.hasReplies ? 'Your comment and the replies under it are deleted.' : 'Your comment is deleted.'
    props.announceRemoval(outcome.ok ? done : outcome.message)
    return
  }
  signedOutNotice.value = outcome.signedOut
  message.value = outcome.message
  // The Delete button gives way to "Sign in to delete": keep focus in the confirmation.
  if (outcome.signedOut) focus(cancelDeleteButton)
}

watch(reader, value => {
  if (!value) return
  if (value.id !== props.authorId) {
    // Someone else signed in: this is not their comment to change.
    editing.value = false
    confirming.value = false
    clearMessage()
  } else if (signedOutNotice.value) {
    // Signed in again: the notice about the ended session has done its job.
    clearMessage()
  }
})
</script>
<template>
  <div v-if="shown" class="comment-own">
    <form v-if="editing" class="comment-form" @submit.prevent="save">
      <label :for="uid">Edit your comment</label>
      <textarea
        :id="uid"
        ref="field"
        v-model="text"
        required
        :maxlength="COMMENT_MAX_LENGTH"
        rows="4"
        :aria-describedby="message ? uid + '-message' : undefined"
      />
      <div class="hero-actions">
        <button v-if="reader" type="submit" class="studio-button" :disabled="sending">
          {{ sending ? 'Saving…' : 'Save' }}
        </button>
        <button
          v-else-if="available && session"
          type="button"
          class="studio-button"
          aria-haspopup="dialog"
          @click="openSignIn"
        >
          Sign in to save
        </button>
        <button type="button" class="quiet-button" :disabled="sending" @click="cancelEdit">Cancel</button>
      </div>
    </form>
    <div v-else-if="confirming" class="comment-confirm" role="group" :aria-labelledby="uid + '-question'">
      <p :id="uid + '-question'">{{ question }}</p>
      <div class="hero-actions">
        <button v-if="reader" type="button" class="quiet-button comment-own-button" :disabled="sending" @click="remove">
          {{ sending ? 'Deleting…' : 'Delete' }}
        </button>
        <button
          v-else-if="available && session"
          type="button"
          class="quiet-button comment-own-button"
          aria-haspopup="dialog"
          @click="openSignIn"
        >
          Sign in to delete
        </button>
        <button
          ref="cancelDeleteButton"
          type="button"
          class="quiet-button comment-own-button"
          :disabled="sending"
          @click="cancelDelete"
        >
          Cancel
        </button>
      </div>
    </div>
    <div v-else class="hero-actions">
      <button ref="editButton" type="button" class="quiet-button comment-own-button" @click="startEdit">Edit</button>
      <button ref="deleteButton" type="button" class="quiet-button comment-own-button" @click="startDelete">Delete</button>
    </div>
    <p v-if="message" :id="uid + '-message'" class="comment-message" role="alert">{{ message }}</p>
    <!-- The page learned of the ended session some other way (another tab, the tab shown again). -->
    <p v-else-if="!reader && session" class="comment-note" role="status">
      You’ve been signed out. Sign in again to {{ editing ? 'save your changes' : 'delete this comment' }}.
    </p>
  </div>
</template>
