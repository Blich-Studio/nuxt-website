<script setup lang="ts">
import type { EditorialArticle, Taxonomy } from '~/types/editorial'
defineProps<{ entry: Taxonomy; articles: EditorialArticle[] }>()
</script>
<template>
  <div class="layout-shell">
    <header class="editorial-intro">
      <NuxtLink to="/blog">Workshop</NuxtLink>
      <h1>{{ entry.name }}</h1>
      <p>{{ entry.description }}</p>
      <p>{{ articles.length }} {{ articles.length === 1 ? 'article' : 'articles' }}</p>
      <ContentMedia v-if="entry.cover" :media="entry.cover" />
    </header>
    <section>
      <h2>Articles</h2>
      <div class="notes-grid"><ArticleCard v-for="article in articles" :key="article.id" :article="article" /></div>
    </section>
  </div>
</template>
