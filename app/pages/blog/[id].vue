<script setup lang="ts">
import type { ArticleDetail } from '~/types/editorial'
import { renderMarkdown } from '~/utils/render-markdown'
const route = useRoute()
const { data } = useCatalog()
const article = computed(() => data.value?.articles.find(entry => entry.slug === route.params.id || entry.id === route.params.id))
if (!article.value) throw createError({ statusCode: 404, statusMessage: 'Article not found' })
if (article.value.id === route.params.id) await navigateTo('/blog/' + article.value.slug, { redirectCode: 301 })
const { data: detail, error } = await useAsyncData(() => 'article-detail:' + article.value?.slug,
  () => $fetch<ArticleDetail>('/api/content/articles/' + encodeURIComponent(article.value?.slug || '')))
if (error.value) throw error.value
const body = computed(() => renderMarkdown(detail.value?.content || ''))
const category = computed(() => data.value?.categories.find(entry => entry.id === article.value?.category_id))
const series = computed(() => data.value?.series.find(entry => entry.id === article.value?.series_id))
const ordered = computed(() => data.value && series.value ? seriesArticles(data.value, series.value.id) : [])
const index = computed(() => ordered.value.findIndex(entry => entry.id === article.value?.id))
const previous = computed(() => ordered.value[index.value - 1])
const next = computed(() => index.value >= 0 ? ordered.value[index.value + 1] : undefined)
const related = computed(() => data.value && article.value ? relatedArticles(data.value, article.value) : [])
const projects = computed(() => data.value && article.value ? articleProjects(data.value, article.value) : [])
const tags = computed(() => data.value?.tags.filter(entry => article.value?.tag_ids.includes(entry.id)) || [])
useEditorialSeo(article, true)
</script>
<template>
  <article v-if="article" class="layout-shell workshop-article">
    <header class="masthead">
      <div>
        <nav class="crumbs" aria-label="Breadcrumb">
          <NuxtLink to="/blog">Workshop</NuxtLink>
          <template v-if="category">
            <span aria-hidden="true">/</span>
            <NuxtLink :to="'/blog/category/' + category.slug">{{ category.name }}</NuxtLink>
          </template>
        </nav>
        <h1>{{ article.title }}</h1>
        <p v-if="article.perex" class="standfirst">{{ article.perex }}</p>
        <div class="byline">
          <strong v-if="detail?.author">{{ detail.author }}</strong>
          <time v-if="article.published_at" :datetime="article.published_at">{{ editorialDate(article.published_at) }}</time>
          <span v-if="article.updated_at && editorialDate(article.updated_at) !== editorialDate(article.published_at)">Updated {{ editorialDate(article.updated_at) }}</span>
          <span v-if="article.read_time">{{ article.read_time }} min read</span>
        </div>
      </div>
      <nav class="context" aria-label="Article links">
        <NuxtLink v-for="project in projects" :key="project.id" :to="'/projects/' + project.slug">
          <small>{{ project.type === 'challenge' ? 'Challenge' : 'Project' }}</small>
          <span>{{ project.title }}</span>
        </NuxtLink>
        <NuxtLink v-if="series" :to="'/series/' + series.slug">
          <small>Series</small><span>{{ series.name }}</span>
        </NuxtLink>
        <a class="discussion-link" href="#comments">Jump to comments <span aria-hidden="true">↓</span></a>
      </nav>
    </header>
    <ContentMedia v-if="article.cover || article.cover_image_url" class="article-cover" :media="article.cover || { url: article.cover_image_url || '', alt: '' }" eager />
    <div class="reading-column">
      <!-- Sanitized Markdown. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="reading-copy" v-html="body" />
      <ul v-if="tags.length" class="article-tags" aria-label="Tags">
        <li v-for="tag in tags" :key="tag.id"><NuxtLink :to="{ path: '/blog', query: { tag: tag.slug } }">{{ tag.name }}</NuxtLink></li>
      </ul>
      <div id="comments" tabindex="-1">
        <GuestComments :key="article.id" section="articles" :id="article.id" />
      </div>
      <nav v-if="previous || next" aria-label="Series navigation" class="series-nav">
        <NuxtLink v-if="previous" :to="'/blog/' + previous.slug">Previous · {{ previous.title }}</NuxtLink>
        <NuxtLink v-if="next" :to="'/blog/' + next.slug">Next · {{ next.title }}</NuxtLink>
      </nav>
    </div>
    <section v-if="related.length" class="studio-section related-reading">
      <div class="section-heading"><h2>Related articles</h2></div>
      <div class="notes-grid"><ArticleCard v-for="entry in related" :key="entry.id" :article="entry" /></div>
    </section>
  </article>
</template>
<style scoped>
.workshop-article { max-width: 68rem; overflow-wrap: anywhere; }
.masthead { display: grid; align-items: end; gap: 2rem; padding-block: clamp(2rem, 5vw, 4.5rem) 2rem; }
.crumbs, .byline, .article-tags, .series-nav { display: flex; flex-wrap: wrap; align-items: baseline; gap: .45rem 1rem; }
.crumbs, .context small { font: 500 .75rem/1.5 var(--font-mono); letter-spacing: .08em; text-transform: uppercase; }
.crumbs { margin-bottom: 1.25rem; color: var(--primary); }
.masthead h1 { font-size: clamp(2.6rem, 5.3vw, 5rem); line-height: 1.02; letter-spacing: -.055em; }
.standfirst { max-width: 54ch; font-size: clamp(1.1rem, 2vw, 1.35rem); margin-block: 1.25rem 0; }
.byline { margin-top: 1.25rem; font-size: .85rem; color: var(--muted-foreground); }
.context { border-top: 2px solid var(--primary); }
.context a { display: grid; padding-block: .65rem; border-bottom: 1px solid var(--border); }
.context small { color: var(--muted-foreground); }
.context a.discussion-link { display: flex; justify-content: space-between; color: var(--primary); }
.workshop-article a:hover { text-decoration: underline; text-underline-offset: .2em; }
.reading-column { width: min(100%, 68ch); margin-inline: auto; font-size: 1.1rem; }
.reading-copy { padding-top: clamp(1.5rem, 4vw, 3rem); line-height: 1.75; }
.reading-copy :deep(p) { color: var(--foreground); }
.reading-copy :deep(:is(h2,h3)) { margin-top: 1.6em; }
.article-tags { list-style: none; padding: 0; font-size: .9rem; }
.article-tags a, .series-nav a { text-decoration: underline; text-underline-offset: .2em; }
#comments { border-top: 2px solid var(--primary); margin-top: 2rem; }
#comments :deep(.comments) { padding-block: 1.5rem 2.5rem; }
.series-nav { justify-content: space-between; padding-block: 1rem; border-top: 1px solid var(--border); }
.related-reading { border-top: 1px solid var(--border); }
@media (min-width: 52rem) {
  .masthead { grid-template-columns: minmax(0, 1fr) minmax(12rem, 17rem); gap: clamp(2rem, 5vw, 5rem); }
}
</style>
