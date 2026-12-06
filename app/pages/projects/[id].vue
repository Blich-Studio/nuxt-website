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
const cover = computed(() => {
  const entry = project.value
  return entry?.cover || (entry?.cover_image_url ? { url: entry.cover_image_url, alt: '' } : undefined)
})
const projectLinks = computed(() => {
  const entry = detail.value
  if (!entry) return []
  return [
    { label: 'Source repository', url: editorialMedia(entry.github_url) },
    { label: 'Project website', url: editorialMedia(entry.external_url) },
    { label: 'itch.io', url: editorialMedia(entry.itchio_url) },
    { label: 'Steam', url: editorialMedia(entry.steam_url) },
    { label: 'Watch video', url: editorialMedia(entry.video_url || entry.youtube_url) },
  ].filter(link => link.url)
})
const hasDetails = computed(() => Boolean(project.value?.technologies.length || detail.value?.genres.length
  || detail.value?.started_at || detail.value?.released_at || detail.value?.objectives.length))
useEditorialSeo(project)
</script>
<template>
  <article v-if="project && detail" class="layout-shell project-detail">
    <header class="editorial-intro project-header">
      <nav class="project-breadcrumbs" aria-label="Project navigation">
        <NuxtLink to="/projects">Games</NuxtLink>
        <template v-if="parent">
          <span aria-hidden="true">/</span>
          <NuxtLink :to="'/projects/' + parent.slug">{{ parent.title }}</NuxtLink>
        </template>
      </nav>
      <p v-if="project.lifecycle" class="eyebrow">{{ project.lifecycle.replaceAll('-', ' ') }}</p>
      <h1>{{ project.title }}</h1>
      <p v-if="project.short_description" class="project-lead">{{ project.short_description }}</p>
      <div v-if="projectLinks.length" class="hero-actions">
        <a v-for="link in projectLinks" :key="link.label" class="studio-button" :href="link.url">
          {{ link.label }} <span aria-hidden="true">↗</span>
        </a>
      </div>
    </header>
    <ContentMedia v-if="cover" class="project-cover" :media="cover" eager />
    <div v-if="description || hasDetails" class="project-overview" :class="{ 'project-overview--split': description && hasDetails }">
      <!-- Sanitized Markdown. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div v-if="description" class="reading-copy project-story" v-html="description" />
      <aside v-if="hasDetails" class="project-facts" aria-label="Project details">
        <section v-if="project.technologies.length">
          <h2 class="eyebrow">Technologies</h2>
          <ul class="project-technologies" role="list">
            <li v-for="technology in project.technologies" :key="technology">{{ technology }}</li>
          </ul>
        </section>
        <dl v-if="detail.genres.length || detail.started_at || detail.released_at" class="project-data">
          <template v-if="detail.genres.length">
            <dt>Genre</dt>
            <dd>{{ detail.genres.join(' · ') }}</dd>
          </template>
          <template v-if="detail.started_at">
            <dt>Started</dt>
            <dd><time :datetime="detail.started_at">{{ editorialDate(detail.started_at) }}</time></dd>
          </template>
          <template v-if="detail.released_at">
            <dt>Released</dt>
            <dd><time :datetime="detail.released_at">{{ editorialDate(detail.released_at) }}</time></dd>
          </template>
        </dl>
        <section v-if="detail.objectives.length">
          <h2 class="eyebrow">Learning objectives</h2>
          <ul class="project-objectives" role="list">
            <li v-for="objective in detail.objectives" :key="objective">{{ objective }}</li>
          </ul>
        </section>
      </aside>
    </div>
    <section v-if="media.length" class="studio-section project-section">
      <h2>Screenshots</h2>
      <div class="projects-grid"><ContentMedia v-for="image in media" :key="image.url" :media="image" /></div>
    </section>
    <section v-if="progress" class="studio-section project-section">
      <h2>Challenge progress</h2>
      <div class="project-progress">
        <p>{{ progress.completed }}<template v-if="progress.target"> / {{ progress.target }}</template> completed</p>
        <progress v-if="progress.percentage !== undefined" :value="progress.percentage" max="100" aria-label="Challenge progress" />
      </div>
      <div v-if="progress.games.length" class="projects-grid">
        <ProjectCard v-for="game in progress.games" :key="game.id" :project="game" />
      </div>
    </section>
    <section v-if="detail.builds.length" class="studio-section project-section">
      <h2>Builds</h2>
      <article v-for="build in detail.builds" :key="build.id" class="project-build">
        <h3>{{ build.version }} · {{ build.platform }}</h3>
        <p v-if="build.released_at">{{ editorialDate(build.released_at) }}</p>
        <p v-if="build.release_notes">{{ build.release_notes }}</p>
        <div class="hero-actions">
          <a v-if="editorialMedia(build.playable_url)" class="studio-button" :href="editorialMedia(build.playable_url)" :aria-label="'Play ' + project.title + ' ' + build.version">Play</a>
          <a v-if="editorialMedia(build.download_url)" class="studio-button" :href="editorialMedia(build.download_url)" :aria-label="'Download ' + project.title + ' ' + build.version">Download</a>
        </div>
      </article>
    </section>
    <section v-if="articles.length" class="studio-section project-section">
      <h2>Development journal</h2>
      <div class="notes-grid"><ArticleCard v-for="article in articles" :key="article.id" :article="article" /></div>
    </section>
    <div id="comments" tabindex="-1">
      <CommentThread :key="project.id" section="projects" :id="project.id" />
    </div>
  </article>
</template>
<style scoped>
.project-header { padding-top: clamp(2rem, 5vw, 4rem); }
.project-header h1 { overflow-wrap: anywhere; }
.project-breadcrumbs {
  display: flex;
  flex-wrap: wrap;
  gap: .75rem;
  margin-bottom: clamp(2rem, 5vw, 3.5rem);
  color: var(--muted-foreground);
  font: .8rem var(--font-mono);
}
.project-breadcrumbs a { text-decoration: underline; text-underline-offset: .25em; }
.project-breadcrumbs a:hover { color: var(--primary); }
.project-breadcrumbs span { color: var(--primary); }
.project-lead {
  max-width: 42rem;
  color: var(--muted-foreground);
  font-size: clamp(1.05rem, 2vw, 1.3rem);
}
.project-cover { margin-bottom: clamp(1.5rem, 4vw, 3rem); }
.project-cover :deep(img) {
  max-height: 42rem;
  object-fit: contain;
  background: var(--card);
  border: 1px solid var(--border);
}
.project-overview {
  display: grid;
  align-items: start;
  gap: clamp(1.5rem, 5vw, 4rem);
  padding-block: clamp(1.5rem, 4vw, 3rem);
  border-top: 1px solid var(--border);
}
.project-overview--split { grid-template-columns: minmax(0, 1fr) minmax(15rem, 22rem); }
.project-story { max-width: 68ch; font-size: 1.06rem; overflow-wrap: anywhere; }
.project-story :deep(> :first-child) { margin-top: 0; }
.project-story :deep(ul), .project-story :deep(ol) { padding-inline-start: 1.4rem; }
.project-story :deep(li + li) { margin-top: .35rem; }
.project-story :deep(h2) { margin-top: 1.75em; font-size: clamp(1.55rem, 3vw, 2.15rem); }
.project-facts {
  display: grid;
  gap: 1.15rem;
  width: 100%;
  max-width: 32rem;
  padding: clamp(1rem, 3vw, 1.5rem);
  border: 1px solid var(--border);
  border-top: 3px solid var(--primary);
  background: var(--card);
}
.project-facts > * + * { padding-top: 1.15rem; border-top: 1px solid var(--border); }
.project-technologies, .project-objectives { padding: 0; margin: 0; list-style: none; }
.project-technologies { display: flex; flex-wrap: wrap; gap: .5rem; }
.project-technologies li { padding: .3rem .6rem; border: 1px solid var(--border); font: .8rem var(--font-mono); }
.project-objectives li { padding: .45rem 0; color: var(--muted-foreground); overflow-wrap: anywhere; }
.project-objectives li + li { border-top: 1px solid var(--border); }
.project-data { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: .45rem 1rem; margin: 0; }
.project-data dd { margin: 0; color: var(--muted-foreground); overflow-wrap: anywhere; }
.project-section { border-top: 1px solid var(--border); }
.project-section > h2 { margin-bottom: 1.35rem; }
.project-progress, .project-build { padding: 1.25rem; border: 1px solid var(--border); background: var(--card); }
.project-progress { max-width: 32rem; margin-bottom: 1.5rem; }
.project-progress p { margin: 0; font-family: var(--font-mono); }
.project-progress progress { display: block; width: 100%; margin-top: .75rem; accent-color: var(--primary); }
.project-build + .project-build { margin-top: 1rem; }
@media (max-width: 760px) {
  .project-overview--split { grid-template-columns: minmax(0, 1fr); }
}
</style>
