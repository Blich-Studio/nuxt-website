<script setup lang="ts">
import type { EditorialPage } from '~/types/editorial'
import { renderMarkdown } from '~/utils/render-markdown'
const props = defineProps<{ page: EditorialPage }>()
const body = computed(() => renderMarkdown(props.page.body || ''))
</script>
<template>
  <div>
    <!-- The Markdown renderer sanitizes the resulting HTML. -->
    <!-- eslint-disable vue/no-v-html -->
    <div v-if="body" class="reading-copy" v-html="body" />
    <section v-for="section in page.sections.filter(item => item.body)" :key="section.title" class="about-story">
      <h2>{{ section.title }}</h2>
      <div class="reading-copy" v-html="renderMarkdown(section.body)" />
    </section>
    <!-- eslint-enable vue/no-v-html -->
  </div>
</template>

<style scoped>
.about-story { display: grid; grid-template-columns: 1fr 1.6fr; gap: 2.5rem; border-top: 1px solid var(--border); padding-block: 2rem; }
@media (max-width: 700px) { .about-story { grid-template-columns: 1fr; gap: 1rem; } }
</style>
