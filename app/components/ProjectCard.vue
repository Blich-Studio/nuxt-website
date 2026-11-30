<script setup lang="ts">
import type { EditorialProject } from '~/types/editorial'
const props = defineProps<{ project: EditorialProject; eager?: boolean }>()
const { data } = useCatalog()
const parent = computed(() => data.value?.projects.find(entry => entry.id === props.project.challenge_id))
const progress = computed(() => props.project.type === 'challenge' && data.value ? challengeProgress(data.value, props.project) : null)
</script>
<template>
  <article class="work-card">
    <ContentMedia class="work-image" v-if="project.cover || project.cover_image_url" :media="project.cover || { url: project.cover_image_url || '', alt: '' }" :eager="eager" />
    <div class="project-card-copy">
      <p v-if="project.lifecycle" class="eyebrow">{{ project.lifecycle.replaceAll('-', ' ') }}</p>
      <h3><NuxtLink :to="'/projects/' + project.slug">{{ project.title }}</NuxtLink></h3>
      <p v-if="project.short_description" class="card-description">{{ project.short_description }}</p>
      <p v-if="parent"><NuxtLink :to="'/projects/' + parent.slug">{{ parent.title }}</NuxtLink></p>
      <p v-if="project.technologies.length">{{ project.technologies.join(' · ') }}</p>
      <p v-if="progress">{{ progress.completed }}<template v-if="progress.target"> / {{ progress.target }}</template> completed</p>
      <progress v-if="progress?.percentage !== undefined" :value="progress.percentage" max="100" :aria-label="project.title + ' progress'" />
    </div>
  </article>
</template>
<style scoped>
.project-card-copy { display: grid; gap: .5rem; padding-top: 1rem; }
.project-card-copy p:not(.eyebrow) { margin: 0; }
progress { accent-color: var(--primary); }
</style>
