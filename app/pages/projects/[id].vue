<script setup lang="ts">
import type { ProjectDetail } from '~/types/editorial'
import { renderMarkdown } from '~/utils/render-markdown'
const route = useRoute()
const { data } = useCatalog()
const project = computed(() => data.value?.projects.find(entry => entry.slug === route.params.id || entry.id === route.params.id))
if (!project.value) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
if (project.value.id === route.params.id) await navigateTo('/projects/' + project.value.slug, { redirectCode: 301 })
const { data: detail, error } = await useAsyncData(() => 'project-detail:' + project.value?.slug,
  () => $fetch<ProjectDetail>('/api/content/projects/' + encodeURIComponent(project.value?.slug || '')))
if (error.value) throw error.value
const parent = computed(() => data.value?.projects.find(entry => entry.id === project.value?.challenge_id))
const progress = computed(() => project.value?.type === 'challenge' && data.value ? challengeProgress(data.value, project.value) : null)
const articles = computed(() => data.value && project.value ? projectArticles(data.value, project.value) : [])
const media = computed(() => detail.value?.screenshots || detail.value?.gallery_urls?.map(url => ({ url, alt: '' })) || [])
const description = computed(() => renderMarkdown(detail.value?.description || ''))
useEditorialSeo(project)
</script>
<template>
  <article v-if="project && detail" class="layout-shell">
    <header class="editorial-intro">
      <NuxtLink to="/projects">Games</NuxtLink>
      <NuxtLink v-if="parent" :to="'/projects/' + parent.slug">{{ parent.title }}</NuxtLink>
      <h1>{{ project.title }}</h1>
      <p v-if="project.lifecycle" class="eyebrow">{{ project.lifecycle.replaceAll('-', ' ') }}</p>
      <p v-if="project.short_description">{{ project.short_description }}</p>
      <ContentMedia v-if="project.cover || project.cover_image_url" :media="project.cover || { url: project.cover_image_url || '', alt: '' }" eager />
    </header>
    <!-- Sanitized Markdown. -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div v-if="description" class="reading-copy" v-html="description" />
    <div v-if="project.technologies.length">
      <h2>Technologies</h2><p>{{ project.technologies.join(' · ') }}</p>
    </div>
    <p v-if="detail.genres.length">{{ detail.genres.join(' · ') }}</p>
    <p v-if="detail.started_at">Started {{ editorialDate(detail.started_at) }}</p>
    <p v-if="detail.released_at">Released {{ editorialDate(detail.released_at) }}</p>
    <div v-if="detail.objectives.length">
      <h2>Objectives</h2><ul><li v-for="objective in detail.objectives" :key="objective">{{ objective }}</li></ul>
    </div>
    <div v-if="detail.github_url || detail.external_url || detail.itchio_url || detail.steam_url || detail.youtube_url || detail.video_url" class="hero-actions">
      <a v-if="editorialMedia(detail.github_url)" :href="editorialMedia(detail.github_url)">Source repository</a>
      <a v-if="editorialMedia(detail.external_url)" :href="editorialMedia(detail.external_url)">Project website</a>
      <a v-if="editorialMedia(detail.itchio_url)" :href="editorialMedia(detail.itchio_url)">itch.io</a>
      <a v-if="editorialMedia(detail.steam_url)" :href="editorialMedia(detail.steam_url)">Steam</a>
      <a v-if="editorialMedia(detail.video_url || detail.youtube_url)" :href="editorialMedia(detail.video_url || detail.youtube_url)">Watch video</a>
    </div>
    <div v-if="media.length" class="projects-grid"><ContentMedia v-for="image in media" :key="image.url" :media="image" /></div>
    <section v-if="progress" class="studio-section">
      <h2>Challenge progress</h2>
      <p>{{ progress.completed }}<template v-if="progress.target"> / {{ progress.target }}</template> completed</p>
      <progress v-if="progress.percentage !== undefined" :value="progress.percentage" max="100" aria-label="Challenge progress" />
      <div v-if="progress.games.length" class="projects-grid">
        <ProjectCard v-for="game in progress.games" :key="game.id" :project="game" />
      </div>
    </section>
    <section v-if="detail.builds.length" class="studio-section">
      <h2>Builds</h2>
      <article v-for="build in detail.builds" :key="build.id">
        <h3>{{ build.version }} · {{ build.platform }}</h3>
        <p v-if="build.released_at">{{ editorialDate(build.released_at) }}</p>
        <p v-if="build.release_notes">{{ build.release_notes }}</p>
        <div class="hero-actions">
          <a v-if="editorialMedia(build.playable_url)" :href="editorialMedia(build.playable_url)" :aria-label="'Play ' + project.title + ' ' + build.version">Play</a>
          <a v-if="editorialMedia(build.download_url)" :href="editorialMedia(build.download_url)" :aria-label="'Download ' + project.title + ' ' + build.version">Download</a>
        </div>
      </article>
    </section>
    <section v-if="articles.length" class="studio-section">
      <h2>Development journal</h2>
      <div class="notes-grid"><ArticleCard v-for="article in articles" :key="article.id" :article="article" /></div>
    </section>
    <GuestComments :key="project.id" section="projects" :id="project.id" />
  </article>
</template>
