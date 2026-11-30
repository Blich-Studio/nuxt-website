<script setup lang="ts">
const page = useEditorialPage('blog')
const route = useRoute()
const { data } = useCatalog()
const category = computed(() => data.value?.categories.find(entry => entry.slug === route.query.category))
const tag = computed(() => data.value?.tags.find(entry => entry.slug === route.query.tag))
const categories = computed(() => data.value?.categories.filter(entry => data.value?.articles.some(article => article.category_id === entry.id)) || [])
const search = computed(() => typeof route.query.search === 'string' ? route.query.search.trim() : '')
const currentPage = computed(() => listingPage(route.query.page))
const pageSize = 12
const notes = computed(() => data.value?.articles.filter(article =>
  (!route.query.category || article.category_id === category.value?.id && !!category.value)
  && (!route.query.tag || !!tag.value && article.tag_ids.includes(tag.value.id))
  && (!search.value || `${article.title} ${article.perex}`.toLowerCase().includes(search.value.toLowerCase()))) || [])
const lead = computed(() => !route.query.category && !route.query.tag && !search.value
  ? notes.value.find(article => article.featured)
  : undefined)
const featured = computed(() => currentPage.value === 1 ? lead.value : undefined)
const remaining = computed(() => notes.value.filter(article => article.id !== lead.value?.id))
const visible = computed(() => {
  const offset = (currentPage.value - 1) * pageSize
  return remaining.value.slice(offset, offset + pageSize)
})
const hasNext = computed(() => remaining.value.length > currentPage.value * pageSize)
function pageLink(page: number) {
  return { path: '/blog', query: { ...route.query, page: page > 1 ? page : undefined } }
}
const seriesHeading = computed(() => page.value?.sections[0]?.title)
</script>
<template>
  <div class="layout-shell">
    <EditorialIntro :page="page"><a class="text-link" href="/feed.xml">RSS</a></EditorialIntro>
    <nav v-if="categories.length" aria-label="Article categories" class="hero-actions">
      <NuxtLink to="/blog" :aria-current="!route.query.category ? 'page' : undefined">All</NuxtLink>
      <NuxtLink v-for="item in categories" :key="item.id" :to="{ path: '/blog', query: { category: item.slug } }"
        :aria-current="category?.id === item.id ? 'page' : undefined">{{ item.name }}</NuxtLink>
    </nav>
    <form action="/blog" class="listing-toolbar" method="get">
      <input v-if="category" type="hidden" name="category" :value="category.slug" />
      <label>Search articles<input type="search" name="search" :value="search" maxlength="200" /></label>
      <label v-if="data?.tags.length">Tag
        <select name="tag" :value="tag?.slug || ''">
          <option value="">All tags</option>
          <option v-for="item in data.tags" :key="item.id" :value="item.slug">{{ item.name }}</option>
        </select>
      </label>
      <button class="studio-button">Search</button>
    </form>
    <section v-if="featured" class="studio-section">
      <h2>Featured article</h2><ArticleCard :article="featured" />
    </section>
    <div v-if="visible.length" class="studio-section">
      <h2>Articles</h2>
      <div class="notes-grid"><ArticleCard v-for="article in visible" :key="article.id" :article="article" /></div>
    </div>
    <p v-if="!visible.length && !featured" class="notice">No published articles found.</p>
    <nav v-if="currentPage > 1 || hasNext" class="pagination" aria-label="Article pages">
      <NuxtLink v-if="currentPage > 1" :to="pageLink(currentPage - 1)">Previous</NuxtLink>
      <span>Page {{ currentPage }}</span>
      <NuxtLink v-if="hasNext" :to="pageLink(currentPage + 1)">Next</NuxtLink>
    </nav>
    <section v-if="data?.series.length" class="studio-section">
      <h2>{{ seriesHeading || 'Editorial series' }}</h2>
      <div class="notes-grid">
        <article v-for="series in data.series" :key="series.id" class="note-card">
          <div class="note-card-copy">
            <h3><NuxtLink :to="'/series/' + series.slug">{{ series.name }}</NuxtLink></h3>
            <p>{{ series.description }}</p>
            <p>{{ seriesArticles(data, series.id).length }} articles</p>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>
<style scoped>
[aria-current="page"] { font-weight: 700; text-decoration: underline; }
</style>
