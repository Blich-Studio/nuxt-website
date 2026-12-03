<script setup lang="ts">
import type { PublicComment } from '~/types/comment'

// One comment or reply, as the anonymous list gives it: name, avatar or initial,
// the staff marker, date and plain text. Rendered on the server.
const props = defineProps<{ comment: PublicComment }>()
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
      <p class="comment-text">{{ comment.content }}</p>
    </div>
  </article>
</template>
