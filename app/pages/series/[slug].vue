<script setup lang="ts">
const route = useRoute()
const { data } = useCatalog()
const entry = computed(() => data.value?.series.find(series => series.slug === route.params.slug))
const articles = computed(() => data.value && entry.value ? seriesArticles(data.value, entry.value.id) : [])
if (!entry.value || !articles.value.length) throw createError({ statusCode: 404, statusMessage: 'Series not found' })
useEditorialSeo(entry)
</script>
<template><TaxonomyListing v-if="entry" :entry="entry" :articles="articles" /></template>
