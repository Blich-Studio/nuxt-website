<script setup lang="ts">
// Rendered in the browser only (inside <ClientOnly>): the reader's own comments
// are recognised by comparing the signed-in reader's id with the author id of
// the anonymous list. The server never knows which comments are "mine".
const props = defineProps<{ authorId: string }>()
const { reader } = useReader()
</script>
<template>
  <span v-if="reader && reader.id === props.authorId" class="comment-badge comment-you">You</span>
</template>
