<script setup lang="ts">
interface Comment { id: string; user: { displayName: string }; content: string; createdAt: string; replies?: Comment[] }
const props = defineProps<{ id: string; section: 'articles' | 'projects' }>()
const endpoint = computed(() => '/api/editorial-comments/' + props.section + '/' + props.id)
const page = ref(1)
const { data, error } = await useFetch<{ data: Comment[]; meta: { totalPages: number } }>(endpoint, { query: { page } })
const form = reactive({ name: '', email: '', comment: '' })
const sending = ref(false)
const message = ref('')
const failed = ref(false)
async function submit() {
  sending.value = true
  message.value = ''
  failed.value = false
  try {
    await $fetch(endpoint.value, { method: 'POST', body: form })
    form.comment = ''
    message.value = 'Your comment was submitted for moderation.'
  } catch (error) {
    failed.value = true
    message.value = (error as { statusCode?: number }).statusCode === 429
      ? 'Too many submissions. Please wait and try again.'
      : 'Your comment could not be submitted. Check your details and try again.'
  } finally {
    sending.value = false
  }
}
</script>
<template>
  <section class="studio-section comments" aria-labelledby="comment-heading">
    <h2 id="comment-heading">Comments</h2>
    <p v-if="error">Comments are temporarily unavailable.</p>
    <div v-for="entry in data?.data" :key="entry.id" class="comment">
      <p><strong>{{ entry.user.displayName }}</strong> <time :datetime="entry.createdAt">{{ editorialDate(entry.createdAt) }}</time></p>
      <p class="comment-text">{{ entry.content }}</p>
      <div v-for="reply in entry.replies" :key="reply.id" class="reply">
        <p><strong>{{ reply.user.displayName }}</strong> <time :datetime="reply.createdAt">{{ editorialDate(reply.createdAt) }}</time></p>
        <p class="comment-text">{{ reply.content }}</p>
      </div>
    </div>
    <nav v-if="page > 1 || (data?.meta.totalPages || 0) > page" aria-label="Comments pages" class="hero-actions">
      <button v-if="page > 1" class="quiet-button" @click="page--">Previous</button>
      <button v-if="(data?.meta.totalPages || 0) > page" class="quiet-button" @click="page++">Next</button>
    </nav>
    <form class="comment-form" @submit.prevent="submit">
      <label>Name<input v-model.trim="form.name" autocomplete="name" required maxlength="100" /></label>
      <label>Email<input v-model.trim="form.email" type="email" autocomplete="email" required maxlength="254" aria-describedby="comment-email-note" /></label>
      <p id="comment-email-note">Your email stays private.</p>
      <label>Comment<textarea v-model.trim="form.comment" required maxlength="3000" rows="5" /></label>
      <button type="submit" class="studio-button" :disabled="sending">Post comment</button>
      <p v-if="message" :role="failed ? 'alert' : 'status'">{{ message }}</p>
    </form>
  </section>
</template>
<style scoped>
.comments { max-width: 48rem; }
.comment { border-bottom: 1px solid var(--border); padding-block: 1rem; }
.comment-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.reply { margin-inline-start: 1.5rem; }
.comment-form { display: grid; gap: .75rem; margin-top: 1rem; }
.comment-form label { display: grid; gap: .25rem; }
.comment-form input, .comment-form textarea {
  background: var(--background); color: inherit; border: 1px solid var(--border); padding: .6rem; font: inherit;
}
.comment-form button { justify-self: start; }
</style>
