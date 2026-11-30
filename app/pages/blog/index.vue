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
function categoryLink(slug?: string) {
  return { path: '/blog', query: { category: slug, search: search.value || undefined, tag: tag.value?.slug } }
}
const seriesHeading = computed(() => page.value?.sections[0]?.title)
const seriesWithCounts = computed(() => {
  const catalog = data.value
  if (!catalog) return []
  return catalog.series.map(series => ({ ...series, articleCount: seriesArticles(catalog, series.id).length }))
})
</script>
<template>
  <div class="layout-shell">
    <EditorialIntro :page="page"><a class="text-link" href="/feed.xml">RSS</a></EditorialIntro>
    <div class="listing-filters">
      <nav v-if="categories.length" aria-label="Article categories" class="listing-categories">
        <NuxtLink :to="categoryLink()" :aria-current="!route.query.category ? 'page' : undefined">All</NuxtLink>
        <NuxtLink v-for="item in categories" :key="item.id" :to="categoryLink(item.slug)"
          :aria-current="category?.id === item.id ? 'page' : undefined">{{ item.name }}</NuxtLink>
      </nav>
      <form action="/blog" class="listing-toolbar" method="get">
        <input v-if="category" type="hidden" name="category" :value="category.slug" />
        <label class="listing-search">Search articles<input type="search" name="search" :value="search" maxlength="200" /></label>
        <label v-if="data?.tags.length">Tag
          <span class="listing-select">
            <select name="tag" :value="tag?.slug || ''">
              <option value="">All tags</option>
              <option v-for="item in data.tags" :key="item.id" :value="item.slug">{{ item.name }}</option>
            </select>
          </span>
        </label>
        <div class="listing-actions">
          <button class="studio-button">Search</button>
          <NuxtLink v-if="route.query.category || route.query.tag || search" class="text-link" to="/blog">Clear filters</NuxtLink>
        </div>
      </form>
    </div>
    <section v-if="visible.length || featured" class="workshop-section">
      <h2>Articles</h2>
      <div class="article-tile-grid">
        <ArticleCard v-if="featured" :article="featured" compact featured />
        <ArticleCard v-for="article in visible" :key="article.id" :article="article" compact />
      </div>
    </section>
    <p v-if="!visible.length && !featured" class="notice">No published articles found.</p>
    <nav v-if="currentPage > 1 || hasNext" class="pagination" aria-label="Article pages">
      <NuxtLink v-if="currentPage > 1" :to="pageLink(currentPage - 1)">Previous</NuxtLink>
      <span>Page {{ currentPage }}</span>
      <NuxtLink v-if="hasNext" :to="pageLink(currentPage + 1)">Next</NuxtLink>
    </nav>
    <section v-if="seriesWithCounts.length" class="workshop-section workshop-series">
      <h2>{{ seriesHeading || 'Editorial series' }}</h2>
      <div class="article-tile-grid">
        <NuxtLink v-for="series in seriesWithCounts" :key="series.id" class="note-card workshop-series-card" :to="'/series/' + series.slug">
          <h3>{{ series.name }}</h3>
          <p>{{ series.description }}</p>
          <span>{{ series.articleCount }} {{ series.articleCount === 1 ? 'article' : 'articles' }}</span>
        </NuxtLink>
      </div>
    </section>
  </div>
</template>
<style scoped>
.workshop-section { display: grid; gap: 1rem; }
.workshop-series { margin-top: clamp(2.5rem, 5vw, 4rem); }
.workshop-series-card { min-height: 0; padding: 1rem; }
.workshop-series-card h3 { font-size: clamp(1.1rem, 2vw, 1.4rem); }
.workshop-series-card p { margin: .55rem 0; font-size: .88rem; line-height: 1.45; }
.workshop-series-card span { color: var(--muted-foreground); font: .72rem/1.5 var(--font-mono); }
</style>
