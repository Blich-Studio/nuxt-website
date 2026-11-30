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
const projects = computed(() => data.value?.projects.filter(entry => article.value?.project_ids.includes(entry.id)) || [])
const tags = computed(() => data.value?.tags.filter(entry => article.value?.tag_ids.includes(entry.id)) || [])
useEditorialSeo(article, true)
</script>
<template>
  <article v-if="article" class="layout-shell">
    <header class="editorial-intro">
      <NuxtLink to="/blog">Workshop</NuxtLink>
      <p v-if="category"><NuxtLink :to="'/blog/category/' + category.slug">{{ category.name }}</NuxtLink></p>
      <h1>{{ article.title }}</h1>
      <p>{{ article.perex }}</p>
      <div class="hero-actions">
        <span v-if="detail?.author">{{ detail.author }}</span>
        <time v-if="article.published_at" :datetime="article.published_at">{{ editorialDate(article.published_at) }}</time>
        <span v-if="article.updated_at && editorialDate(article.updated_at) !== editorialDate(article.published_at)">Updated {{ editorialDate(article.updated_at) }}</span>
        <span>{{ article.read_time }} min read</span>
        <NuxtLink v-if="series" :to="'/series/' + series.slug">{{ series.name }}</NuxtLink>
      </div>
      <ContentMedia v-if="article.cover || article.cover_image_url" :media="article.cover || { url: article.cover_image_url || '', alt: '' }" eager />
    </header>
    <!-- Sanitized Markdown. -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div class="reading-copy" v-html="body" />
    <ul v-if="tags.length" class="hero-actions" aria-label="Tags">
      <li v-for="tag in tags" :key="tag.id"><NuxtLink :to="{ path: '/blog', query: { tag: tag.slug } }">{{ tag.name }}</NuxtLink></li>
    </ul>
    <nav v-if="previous || next" aria-label="Series navigation" class="hero-actions">
      <NuxtLink v-if="previous" :to="'/blog/' + previous.slug">Previous · {{ previous.title }}</NuxtLink>
      <NuxtLink v-if="next" :to="'/blog/' + next.slug">Next · {{ next.title }}</NuxtLink>
    </nav>
    <section v-if="projects.length" class="studio-section">
      <h2>Related projects</h2><div class="projects-grid"><ProjectCard v-for="project in projects" :key="project.id" :project="project" /></div>
    </section>
    <section v-if="related.length" class="studio-section">
      <h2>Related articles</h2><div class="notes-grid"><ArticleCard v-for="entry in related" :key="entry.id" :article="entry" /></div>
    </section>
    <GuestComments :key="article.id" section="articles" :id="article.id" />
  </article>
</template>
