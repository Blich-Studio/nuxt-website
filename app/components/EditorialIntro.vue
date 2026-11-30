<script setup lang="ts">
import type { EditorialPage } from '~/types/editorial'
defineProps<{ page?: EditorialPage }>()
</script>
<template>
  <header v-if="page" class="editorial-intro">
    <p v-if="page.eyebrow" class="eyebrow">{{ page.eyebrow }}</p>
    <h1>{{ page.title }}</h1>
    <p v-if="page.introduction">{{ page.introduction }}</p>
    <slot />
    <div v-if="page.actions.length" class="hero-actions">
      <NuxtLink v-for="action in page.actions" :key="action.url" class="studio-button" :to="editorialMedia(action.url)">{{ action.label }}</NuxtLink>
    </div>
    <ContentMedia v-if="page.cover" :media="page.cover" />
  </header>
</template>
