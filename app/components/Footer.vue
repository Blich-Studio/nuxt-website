<script setup lang="ts">
const { data } = useCatalog()
const settings = computed(() => data.value?.settings)
const privacy = computed(() => data.value?.pages.find(page => page.slug === 'privacy'))
</script>
<template>
  <footer class="site-footer">
    <div class="layout-shell">
      <div class="footer-top">
        <div v-if="settings?.footer_title || settings?.footer_description || settings?.tagline">
          <p v-if="settings.tagline" class="eyebrow">{{ settings.tagline }}</p>
          <h2 v-if="settings.footer_title">{{ settings.footer_title }}</h2>
          <p v-if="settings.footer_description">{{ settings.footer_description }}</p>
        </div>
        <div class="footer-follow">
          <a class="studio-button" href="/feed.xml">RSS</a>
          <a v-for="link in settings?.links" :key="link.url" :href="editorialMedia(link.url)" class="text-link">{{ link.label }}</a>
        </div>
      </div>
      <div class="footer-bottom">
        <NuxtLink v-if="settings" to="/">© {{ new Date().getFullYear() }} {{ settings.name }}</NuxtLink>
        <NuxtLink to="/contact">Contact &amp; links</NuxtLink>
        <NuxtLink v-if="privacy" to="/privacy">Privacy</NuxtLink>
      </div>
    </div>
  </footer>
</template>
<style scoped>
.site-footer { border-top: 1px solid var(--border); margin-top: 4rem; padding: 2rem 0; }
.footer-top, .footer-bottom, .footer-follow { display: flex; flex-wrap: wrap; gap: 1rem; align-items: baseline; }
.footer-top { justify-content: space-between; }
.footer-bottom { margin-top: 2rem; }
</style>
