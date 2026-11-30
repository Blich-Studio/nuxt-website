<script setup lang="ts">
const page = useEditorialPage('about')
</script>
<template>
  <div class="layout-shell">
    <EditorialIntro :page="page" />
    <EditorialBody v-if="page" :page="page" />
  </div>
</template>
