<script setup lang="ts">
const route = useRoute()
const { data } = useCatalog()
const entry = computed(() => data.value?.categories.find(category => category.slug === route.params.slug))
const articles = computed(() => entry.value ? data.value?.articles.filter(article => article.category_id === entry.value?.id) || [] : [])
if (!entry.value || !articles.value.length) throw createError({ statusCode: 404, statusMessage: 'Category not found' })
useEditorialSeo(entry)
</script>
<template><TaxonomyListing v-if="entry" :entry="entry" :articles="articles" /></template>
