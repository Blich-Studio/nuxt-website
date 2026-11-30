<script setup lang="ts">
import type { Media } from '~/types/editorial'
defineProps<{ media: Media; eager?: boolean }>()
</script>
<template>
  <figure v-if="editorialMedia(media.url)" class="content-media">
    <img :src="editorialMedia(media.url)" :alt="media.alt" :loading="eager ? 'eager' : 'lazy'" decoding="async" />
    <figcaption v-if="media.caption">{{ media.caption }}</figcaption>
  </figure>
</template>
<style scoped>
.content-media { margin: 0; }
img { display: block; width: 100%; height: auto; }
figcaption { margin-block: .5rem; }
</style>
