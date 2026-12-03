<script setup lang="ts">
import type { CommentPage } from '~/types/comment'

// The comments under an article or project. The list is an anonymous read,
// rendered on the server and the same for every visitor. Everything that
// depends on who is signed in (the form, the sign-in prompt, Reply, "You")
// lives in child components inside <ClientOnly> and appears after load.
const props = defineProps<{ id: string; section: 'articles' | 'projects' }>()
const endpoint = computed(() => '/api/editorial-comments/' + props.section + '/' + props.id)
const page = ref(1)
const { data, error, refresh } = await useFetch<CommentPage>(endpoint, { query: { page } })
// One reply form is open at a time.
const replyingTo = ref<string | null>(null)

/** Reads the list again after a post: a new comment is first on page one, a reply stays on this page. */
async function reload(kind: 'comment' | 'reply'): Promise<void> {
  if (kind === 'comment') page.value = 1
  await refresh()
  if (error.value) throw error.value
}
</script>
<template>
  <section class="studio-section comments" aria-labelledby="comment-heading">
    <h2 id="comment-heading">Comments</h2>
    <ClientOnly>
      <CommentComposer :section="section" :target-id="id" :reload="reload" />
    </ClientOnly>
    <p v-if="error">Comments are temporarily unavailable.</p>
    <p v-else-if="data && !data.data.length && page === 1" class="comment-note">No comments yet.</p>
    <ol v-if="data?.data.length" class="comment-list">
      <li v-for="entry in data.data" :key="entry.id" class="comment">
        <CommentEntry :comment="entry" />
        <ol v-if="entry.replies?.length" class="comment-list comment-replies">
          <li v-for="reply in entry.replies" :key="reply.id" class="reply">
            <CommentEntry :comment="reply" />
          </li>
        </ol>
        <ClientOnly>
          <CommentComposer
            :section="section"
            :target-id="id"
            :parent-id="entry.id"
            :open="replyingTo === entry.id"
            :reload="reload"
            @open="replyingTo = entry.id"
            @close="replyingTo = null"
          />
        </ClientOnly>
      </li>
    </ol>
    <nav v-if="page > 1 || (data?.meta.totalPages || 0) > page" aria-label="Comments pages" class="hero-actions">
      <button v-if="page > 1" type="button" class="quiet-button" @click="page--">Previous</button>
      <button v-if="(data?.meta.totalPages || 0) > page" type="button" class="quiet-button" @click="page++">Next</button>
    </nav>
  </section>
</template>
<!-- Not scoped: these rules also style the child components of the thread. Every class starts with "comment". -->
<style>
.comments { max-width: 48rem; }
.comments .comment-list { list-style: none; margin: 0; padding: 0; }
.comments .comment { border-bottom: 1px solid var(--border); padding-block: 1rem; }
.comments .comment-replies { margin: .75rem 0 0 1.25rem; padding-left: 1rem; border-left: 2px solid var(--border); }
.comments .reply + .reply { margin-top: .75rem; }
.comment-entry { display: flex; gap: .75rem; align-items: flex-start; }
.comment-avatar {
  width: 36px; height: 36px; flex-shrink: 0; border-radius: 50%;
  border: 1px solid var(--border); object-fit: cover; background: var(--card);
}
.comment-initial { display: grid; place-items: center; font-size: .9rem; font-weight: 600; text-transform: uppercase; }
.comment-body { min-width: 0; flex: 1; }
.comment-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: .25rem .6rem; margin: 0 0 .25rem; }
.comment-meta time { color: var(--muted-foreground); font-size: .85em; }
.comment-name { overflow-wrap: anywhere; }
.comment-badge {
  font: 500 .68rem/1.7 var(--font-mono); letter-spacing: .08em; text-transform: uppercase;
  padding: 0 .4rem; border: 1px solid var(--border);
}
.comment-staff { border-color: var(--primary); color: var(--primary); }
.comment-text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.comment-composer { margin-block: 1rem; }
.comment-composer-reply { margin: .5rem 0 0 calc(36px + .75rem); }
.comment-reply-button { min-height: 44px; font-size: .9em; }
.comment-form { display: grid; gap: .6rem; }
.comment-form textarea {
  width: 100%; background: var(--background); color: inherit; border: 1px solid var(--border);
  padding: .6rem; font: inherit; resize: vertical;
}
.comment-as, .comment-note { margin: 0; color: var(--muted-foreground); font-size: .9em; }
.comment-sign-in { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem 1.25rem; }
.comment-sign-in p { margin: 0; }
.comment-message { margin: .6rem 0 0; }
.comment-message[role="alert"] { font-weight: 600; }
@media (max-width: 420px) {
  .comments .comment-replies { margin-left: .25rem; padding-left: .75rem; }
  .comment-composer-reply { margin-left: 0; }
}
</style>
