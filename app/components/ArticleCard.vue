<script setup lang="ts">
import type { EditorialArticle } from '~/types/editorial'
const props = defineProps<{ article: EditorialArticle }>()
const { data } = useCatalog()
const category = computed(() => data.value?.categories.find(entry => entry.id === props.article.category_id))
const series = computed(() => data.value?.series.find(entry => entry.id === props.article.series_id))
</script>
<template>
  <article class="note-card">
    <ContentMedia v-if="article.cover || article.cover_image_url" :media="article.cover || { url: article.cover_image_url || '', alt: '' }" />
    <div class="note-card-copy">
      <p class="eyebrow">
        <NuxtLink v-if="category" :to="'/blog/category/' + category.slug">{{ category.name }}</NuxtLink>
        <time v-if="article.published_at" :datetime="article.published_at">{{ editorialDate(article.published_at) }}</time>
      </p>
      <h3><NuxtLink :to="'/blog/' + article.slug">{{ article.title }}</NuxtLink></h3>
      <p>{{ article.perex }}</p>
      <p v-if="article.read_time || series">
        <span v-if="article.read_time">{{ article.read_time }} min read</span>
        <NuxtLink v-if="series" :to="'/series/' + series.slug">{{ series.name }}</NuxtLink>
      </p>
    </div>
  </article>
</template>
<style scoped>
.eyebrow, .note-card-copy > p:last-child { display: flex; flex-wrap: wrap; gap: .6rem; }
</style>
