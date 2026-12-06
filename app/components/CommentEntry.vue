<script setup lang="ts">
import type { PublicComment } from '~/types/comment'

// One comment or reply, as the anonymous list gives it: name, avatar or initial,
// the staff marker, date and plain text. Rendered on the server. Edit and Delete
// for the reader's own comment appear in the browser only, inside <ClientOnly>.
const props = defineProps<{
  comment: PublicComment
  /** A top-level comment with replies under it. */
  hasReplies?: boolean
  /** Reads the anonymous list again after an edit or a delete. */
  reload: () => Promise<void>
  /** Tells the thread that this comment left the page, and why. */
  announceRemoval: (message: string) => void
  /** Says something in the thread's status line; the comment stays. */
  announce: (message: string) => void
}>()
// Set only by the reader's own actions in the browser: never on the server.
const editing = ref(false)
/** Text the reader just saved, shown at once; the list's own text takes over when it changes. */
const saved = ref<string>()
const text = computed(() => saved.value ?? props.comment.content)
watch(() => props.comment.content, () => { saved.value = undefined })
const failed = ref(false)
const image = ref<HTMLImageElement>()
// The avatar is the sign-in provider's address: loaded lazily, with no referrer.
const avatar = computed(() => failed.value ? undefined : editorialMedia(props.comment.user.avatarUrl))
const initial = computed(() => Array.from(props.comment.user.displayName.trim())[0] || '?')
// An image that failed before the page became interactive fires no `error` here.
onMounted(() => {
  if (image.value?.complete && image.value.naturalWidth === 0) failed.value = true
})
</script>
<template>
  <article class="comment-entry">
    <img
      v-if="avatar"
      ref="image"
      class="comment-avatar"
      :src="avatar"
      alt=""
      width="36"
      height="36"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <span v-else class="comment-avatar comment-initial" aria-hidden="true">{{ initial }}</span>
    <div class="comment-body">
      <p class="comment-meta">
        <strong class="comment-name">{{ comment.user.displayName }}</strong>
        <span v-if="comment.user.isStaff" class="comment-badge comment-staff">Staff</span>
        <ClientOnly><CommentYou :author-id="comment.user.id" /></ClientOnly>
        <time :datetime="comment.createdAt">{{ editorialDate(comment.createdAt) }}</time>
      </p>
      <p v-if="!editing" class="comment-text">{{ text }}</p>
      <div class="comment-actions">
        <!-- Reply, for a top-level comment: given by the thread, inside its own <ClientOnly>. -->
        <slot name="actions" />
        <ClientOnly>
          <CommentOwnActions
            v-model:editing="editing"
            :comment-id="comment.id"
            :author-id="comment.user.id"
            :content="text"
            :has-replies="!!hasReplies"
            :reload="reload"
            :announce-removal="announceRemoval"
            :announce="announce"
            @saved="saved = $event"
          />
        </ClientOnly>
      </div>
    </div>
  </article>
</template>
