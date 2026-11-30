<script setup lang="ts">
const page = useEditorialPage('projects')
const { data } = useCatalog()
const route = useRoute()
const search = computed(() => typeof route.query.search === 'string' ? route.query.search.trim() : '')
const type = computed(() => typeof route.query.type === 'string' ? route.query.type : '')
const currentPage = computed(() => listingPage(route.query.page))
const pageSize = 12
const types = computed(() => [...new Set(data.value?.projects.map(entry => entry.type))].filter(Boolean).sort())
const matches = computed(() => data.value?.projects.filter(entry =>
  (!type.value || entry.type === type.value)
  && (!search.value || `${entry.title} ${entry.short_description || ''}`.toLowerCase().includes(search.value.toLowerCase()))) || [])
const groups = computed(() => {
  const challenges = matches.value.filter(project => project.type === 'challenge')
  const works = matches.value.filter(project => project.type !== 'challenge')
  const offset = (currentPage.value - 1) * pageSize
  const visible = [...challenges, ...works].slice(offset, offset + pageSize)
  return [
    { title: 'Challenges', entries: visible.filter(project => project.type === 'challenge') },
    { title: 'Games', entries: visible.filter(project => project.type === 'game') },
    { title: 'Experiments and other projects', entries: visible.filter(project => project.type !== 'challenge' && project.type !== 'game') },
  ]
})
function pageLink(page: number) {
  return { path: '/projects', query: { ...route.query, page: page > 1 ? page : undefined } }
}
</script>
<template>
  <div class="layout-shell">
    <EditorialIntro :page="page" />
    <EditorialBody v-if="page" :page="page" />
    <form v-if="data?.projects.length" action="/projects" class="listing-filters listing-toolbar" method="get">
      <label class="listing-search">Search projects<input type="search" name="search" :value="search" maxlength="200" /></label>
      <label>Project type
        <span class="listing-select">
          <select name="type" :value="type">
            <option value="">All work</option>
            <option v-for="item in types" :key="item" :value="item">{{ item }}</option>
          </select>
        </span>
      </label>
      <div class="listing-actions">
        <button class="studio-button">Search</button>
        <NuxtLink v-if="type || search" class="text-link" to="/projects">Clear filters</NuxtLink>
      </div>
    </form>
    <p v-if="!groups.some(group => group.entries.length)" class="notice">No projects have been published.</p>
    <template v-for="group in groups" :key="group.title">
      <section v-if="group.entries.length" class="studio-section">
        <h2>{{ group.title }}</h2>
        <div class="projects-grid"><ProjectCard v-for="project in group.entries" :key="project.id" :project="project" /></div>
      </section>
    </template>
    <nav v-if="currentPage > 1 || matches.length > currentPage * pageSize" class="pagination" aria-label="Project pages">
      <NuxtLink v-if="currentPage > 1" :to="pageLink(currentPage - 1)">Previous</NuxtLink>
      <span>Page {{ currentPage }}</span>
      <NuxtLink v-if="matches.length > currentPage * pageSize" :to="pageLink(currentPage + 1)">Next</NuxtLink>
    </nav>
  </div>
</template>
