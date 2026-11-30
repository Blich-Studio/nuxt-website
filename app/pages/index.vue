<script setup lang="ts">
const page = useEditorialPage('home')
const { data } = useCatalog()
const featured = computed(() => data.value?.projects.find(entry => entry.featured))
const notes = computed(() => data.value?.articles.filter(entry => entry.featured).slice(0, 3) || [])
</script>
<template>
  <div class="layout-shell home-page">
    <section v-if="page || featured" class="home-hero">
      <EditorialIntro :page="page" />
      <ProjectCard v-if="featured" :project="featured" eager />
    </section>
    <div v-if="notes.length" class="studio-section">
      <h2>Featured articles</h2>
      <div class="notes-grid"><ArticleCard v-for="article in notes" :key="article.id" :article="article" /></div>
    </div>
    <EditorialBody v-if="page" :page="page" />
  </div>
</template>
<style scoped>
.home-hero {
  padding-block: 4.5rem 4rem;
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 5%;
  align-items: center;
}
.home-hero :deep(.editorial-intro) { padding: 0; }
.home-hero :deep(.editorial-intro h1) { font-size: clamp(3rem, 8vw, 7rem); overflow-wrap: anywhere; }
@media (max-width: 800px) {
  .home-hero { grid-template-columns: 1fr; gap: 2rem; padding-top: 2.5rem; }
}
</style>
