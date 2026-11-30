<script setup lang="ts">
import type { EditorialArticle } from '~/types/editorial'
const props = defineProps<{ article: EditorialArticle; compact?: boolean; featured?: boolean }>()
const { data } = useCatalog()
const category = computed(() => data.value?.categories.find(entry => entry.id === props.article.category_id))
const series = computed(() => data.value?.series.find(entry => entry.id === props.article.series_id))
const articlePath = computed(() => '/blog/' + props.article.slug)
const cover = computed(() => props.article.cover || (props.article.cover_image_url
  ? { url: props.article.cover_image_url, alt: '' }
  : undefined))
</script>
<template>
  <article class="note-card" :class="{ 'note-card--compact': compact, 'note-card--featured': featured }">
    <NuxtLink v-if="cover && editorialMedia(cover.url)" class="note-card-cover" :to="articlePath" :aria-label="article.title" tabindex="-1">
      <img :src="editorialMedia(cover.url)" :alt="cover.alt" loading="lazy" decoding="async" />
    </NuxtLink>
    <p v-if="cover?.caption && !compact" class="note-card-caption">{{ cover.caption }}</p>
    <div class="note-card-copy">
      <p v-if="featured || category || article.published_at" class="eyebrow">
        <span v-if="featured" class="note-card-featured">Featured</span>
        <NuxtLink v-if="category" :to="'/blog/category/' + category.slug">{{ category.name }}</NuxtLink>
        <time v-if="article.published_at" :datetime="article.published_at">{{ editorialDate(article.published_at) }}</time>
      </p>
      <h3><NuxtLink :to="articlePath">{{ article.title }}</NuxtLink></h3>
      <p v-if="article.perex" class="note-card-excerpt">{{ article.perex }}</p>
      <p v-if="article.read_time || series" class="note-card-meta">
        <span v-if="article.read_time">{{ article.read_time }} min read</span>
        <NuxtLink v-if="series" :to="'/series/' + series.slug">{{ series.name }}</NuxtLink>
      </p>
    </div>
  </article>
</template>
<style scoped>
.eyebrow, .note-card-meta { display: flex; flex-wrap: wrap; gap: .3rem .6rem; }
.note-card-cover { display: block; min-width: 0; overflow: hidden; background: var(--secondary); }
.note-card-cover img { display: block; width: 100%; }
.note-card-caption { margin: .4rem 0 1rem; font-size: .85rem; }
.note-card-copy { min-width: 0; overflow-wrap: anywhere; }
.note-card-copy h3 a:hover,
.note-card-copy h3 a:focus-visible { color: var(--primary); }
.note-card-excerpt, .note-card-meta { color: var(--muted-foreground); }
.note-card-meta { font: .72rem/1.5 var(--font-mono); }
.note-card--compact { min-height: 0; padding: 0; }
.note-card--compact .note-card-cover { height: clamp(6.5rem, 11vw, 8.5rem); }
.note-card--compact .note-card-cover img { height: 100%; object-fit: cover; }
.note-card--compact .note-card-copy { padding: .9rem 1rem; }
.note-card--compact h3 { font-size: clamp(1.1rem, 2vw, 1.4rem); }
.note-card--compact .eyebrow { margin-bottom: .45rem; }
.note-card--compact .note-card-excerpt {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  margin: .55rem 0;
  font-size: .88rem;
  line-height: 1.45;
}
.note-card--compact .note-card-meta { margin: .55rem 0 0; }
.note-card--featured { border-top: 3px solid var(--primary); }
.note-card-featured { color: var(--primary); }
</style>
