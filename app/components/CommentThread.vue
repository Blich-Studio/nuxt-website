<script setup lang="ts">
import type { CommentPage } from '~/types/comment'
import { pageAfterChange } from '~/utils/comment-posting'

// The comments under an article or project. The list is an anonymous read,
// rendered on the server and the same for every visitor. Everything that
// depends on who is signed in (the form, the sign-in prompt, Reply, "You",
// Edit and Delete) lives in child components inside <ClientOnly> and appears
// after load.
const props = defineProps<{ id: string; section: 'articles' | 'projects' }>()
const endpoint = computed(() => '/api/editorial-comments/' + props.section + '/' + props.id)
const page = ref(1)
const { data, error, refresh } = await useFetch<CommentPage>(endpoint, { query: { page } })
// One reply form is open at a time.
const replyingTo = ref<string | null>(null)

/** Reads the list again after a post: a new comment is first on page one, a reply stays on this page. */
async function reload(kind: 'comment' | 'reply'): Promise<void> {
  notice.value = ''
  if (kind === 'comment') page.value = 1
  await refresh()
  if (error.value) throw error.value
}

/** Reads this page again after an edit or a delete; when the page emptied, shows the one before. */
async function reloadAfterChange(): Promise<void> {
  // An earlier notice is over; the one for this change is set after the list is read.
  notice.value = ''
  await refresh()
  if (error.value) throw error.value
  const next = pageAfterChange(page.value, data.value?.data.length ?? 0, data.value?.meta.totalPages ?? 0)
  if (next === page.value) return
  page.value = next
  await refresh()
  if (error.value) throw error.value
}

// Comments the reader deleted, or that turned out to be gone. They leave the
// page at once, also when the list could not be read again. Filled only by the
// reader's own actions in the browser, so the server-rendered list is untouched.
const removed = ref<string[]>([])
const entries = computed(() => (data.value?.data ?? [])
  .filter(entry => !removed.value.includes(entry.id))
  .map(entry => ({ ...entry, replies: entry.replies?.filter(reply => !removed.value.includes(reply.id)) })))
/** What just happened to a comment that is no longer on the page. Focus goes here, not to the top. */
const notice = ref('')
const noticeLine = ref<HTMLElement>()
async function announce(message: string): Promise<void> {
  notice.value = message
  await nextTick()
  noticeLine.value?.focus()
}
function onRemoved(id: string, message: string): Promise<void> {
  removed.value = [...removed.value, id]
  return announce(message)
}
watch(page, () => { notice.value = '' })
</script>
<template>
  <section class="studio-section comments" aria-labelledby="comment-heading">
    <h2 id="comment-heading">Comments</h2>
    <ClientOnly>
      <CommentComposer :section="section" :target-id="id" :reload="reload" />
    </ClientOnly>
    <p v-if="notice" ref="noticeLine" class="comment-message" role="status" tabindex="-1">{{ notice }}</p>
    <p v-if="error">Comments are temporarily unavailable.</p>
    <p v-else-if="data && !entries.length && page === 1" class="comment-note">No comments yet.</p>
    <ol v-if="entries.length" class="comment-list">
      <li v-for="entry in entries" :key="entry.id" class="comment">
        <CommentEntry
          :comment="entry"
          :has-replies="!!entry.replies?.length"
          :reload="reloadAfterChange"
          :announce-removal="message => onRemoved(entry.id, message)"
          :announce="announce"
        >
          <template #actions>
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
          </template>
        </CommentEntry>
        <ol v-if="entry.replies?.length" class="comment-list comment-replies">
          <li v-for="reply in entry.replies" :key="reply.id" class="reply">
            <CommentEntry
              :comment="reply"
              :reload="reloadAfterChange"
              :announce-removal="message => onRemoved(reply.id, message)"
              :announce="announce"
            />
          </li>
        </ol>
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
/* One quiet row under a comment: Reply, then Edit and Delete on the reader's own. */
.comment-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0 1.1rem; margin-top: .15rem; }
.comment-actions > .comment-composer { margin: 0; }
.comment-own > .hero-actions { gap: 0 1.1rem; }
.comment-reply-button, .comment-own-button {
  min-height: 32px; padding: 0; font-size: .85rem; color: var(--muted-foreground); text-decoration: none;
}
.comment-reply-button:hover, .comment-own-button:hover,
.comment-reply-button:focus-visible, .comment-own-button:focus-visible {
  color: var(--foreground); text-decoration: underline;
}
@media (pointer: coarse) {
  .comment-reply-button, .comment-own-button { min-height: 44px; }
}
/* An open form, a question or a message takes the whole row. */
.comment-actions > .comment-composer:has(form, .comment-message) { flex: 1 0 100%; order: 1; margin-top: .5rem; }
.comment-own:has(form, .comment-confirm, .comment-message, .comment-note) { flex: 1 0 100%; }
.comment-actions:has(.comment-own form, .comment-confirm) .comment-reply-button { display: none; }
.comment-own .comment-form { margin-top: .25rem; }
.comment-confirm p { margin: .5rem 0 .25rem; }
.comment-confirm .comment-own-button { color: inherit; text-decoration: underline; }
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
}
</style>
