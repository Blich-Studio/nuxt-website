<script setup lang="ts">
const page = useEditorialPage('home')
const { data } = useCatalog()
const featuredProject = computed(() => data.value?.projects.find(entry => entry.featured))
const featuredArticles = computed(() => data.value?.articles.filter(entry => entry.featured).slice(0, 3) || [])
const lead = computed(() => featuredArticles.value[0])
const more = computed(() => featuredArticles.value.slice(1))
</script>
<template>
  <div class="layout-shell home-page">
    <section v-if="page || featuredProject || lead" class="home-hero" :class="{ 'home-hero--split': featuredProject && (page || lead) }">
      <div v-if="page || lead" class="home-intro">
        <EditorialIntro :page="page" />
        <ArticleCard v-if="lead" :article="lead" compact featured />
      </div>
      <ProjectCard v-if="featuredProject" :project="featuredProject" eager />
    </section>
    <section v-if="more.length" class="studio-section">
      <h2>More featured articles</h2>
      <div class="article-tile-grid"><ArticleCard v-for="article in more" :key="article.id" :article="article" compact /></div>
    </section>
    <EditorialBody v-if="page" :page="page" />
  </div>
</template>
<style scoped>
.home-hero {
  padding-block: 4.5rem 4rem;
  display: grid;
  gap: 5%;
  align-items: center;
}
.home-hero--split { grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); }
.home-intro .note-card { max-width: 34rem; margin-top: 1.5rem; }
.home-hero :deep(.editorial-intro) { padding: 0; }
.home-hero :deep(.editorial-intro h1) { font-size: clamp(3rem, 8vw, 7rem); overflow-wrap: anywhere; }
@media (max-width: 800px) {
  .home-hero { gap: 2rem; padding-top: 2.5rem; }
  .home-hero--split { grid-template-columns: minmax(0, 1fr); }
}
</style>
