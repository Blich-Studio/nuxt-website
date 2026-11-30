<script setup lang="ts">
const { error, refresh } = useCatalog()
if (import.meta.server) {
  const event = useRequestEvent()
  if (event) {
    event.node.res.setHeader('Cache-Control', 'no-store')
    if (error.value) event.node.res.statusCode = 503
  }
}
</script>
<template>
  <div>
    <a href="#main-content" class="sr-only">Skip to main content</a>
    <Navigation />
    <main id="main-content">
      <div v-if="error" class="layout-shell notice" role="alert">
        <p>Content is temporarily unavailable.</p>
        <button type="button" class="quiet-button" @click="refresh()">Try again</button>
      </div>
      <NuxtPage v-else />
    </main>
    <Footer />
  </div>
</template>
