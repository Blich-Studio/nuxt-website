<script setup lang="ts">
const page = useEditorialPage('privacy')
if (!page.value) throw createError({ statusCode: 404, statusMessage: 'Page not found' })
</script>
<template>
  <div class="layout-shell">
    <EditorialIntro :page="page" />
    <EditorialBody v-if="page" :page="page" />
  </div>
</template>
