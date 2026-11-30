<script setup lang="ts">
const page = useEditorialPage('contact')
const { data } = useCatalog()
const settings = computed(() => data.value?.settings)
</script>
<template>
  <div class="layout-shell">
    <EditorialIntro :page="page" />
    <EditorialBody v-if="page" :page="page" />
    <address v-if="settings?.contact_email">
      <a :href="'mailto:' + settings.contact_email">{{ settings.contact_email }}</a>
    </address>
    <ul v-if="settings?.links.length">
      <li v-for="link in settings.links" :key="link.url">
        <a :href="editorialMedia(link.url)">{{ link.label }}</a>
        <p v-if="link.description">{{ link.description }}</p>
      </li>
    </ul>
  </div>
</template>
