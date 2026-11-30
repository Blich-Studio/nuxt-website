<script setup lang="ts">
const page = useEditorialPage('contact')
const { data } = useCatalog()
const settings = computed(() => data.value?.settings)

const platformIcons: Record<string, string> = {
  'discord.com': 'simple-icons:discord',
  'discord.gg': 'simple-icons:discord',
  'github.com': 'simple-icons:github',
  'instagram.com': 'simple-icons:instagram',
  'itch.io': 'simple-icons:itchdotio',
  'tiktok.com': 'simple-icons:tiktok',
  'twitter.com': 'simple-icons:x',
  'x.com': 'simple-icons:x',
  'youtu.be': 'simple-icons:youtube',
  'youtube.com': 'simple-icons:youtube',
}

function iconForLink(href: string) {
  if (href === '/feed.xml') return 'lucide:rss'
  if (href.startsWith('/')) return 'lucide:link'
  const hostname = new URL(href).hostname
  const platform = Object.keys(platformIcons).find(domain => hostname === domain || hostname.endsWith('.' + domain))
  return (platform && platformIcons[platform]) || 'lucide:link'
}

const links = computed(() => {
  const contacts = settings.value
  if (!contacts) return []

  const socialLinks = contacts.links.flatMap(link => {
    const href = editorialMedia(link.url)
    if (!href) return []
    return [{
      label: link.label,
      href,
      description: link.description,
      icon: iconForLink(href),
      external: !href.startsWith('/'),
    }]
  })

  if (!contacts.contact_email) return socialLinks
  return [{
    label: 'Email',
    href: 'mailto:' + contacts.contact_email,
    description: contacts.contact_email,
    icon: 'lucide:mail',
    external: false,
  }, ...socialLinks]
})
</script>
<template>
  <div class="layout-shell">
    <EditorialIntro :page="page" />
    <EditorialBody v-if="page" :page="page" />
    <ul v-if="links.length" class="contact-grid" role="list">
      <li v-for="link in links" :key="link.href">
        <a
          class="contact-card"
          :href="link.href"
          :target="link.external ? '_blank' : undefined"
          :rel="link.external ? 'noopener noreferrer' : undefined"
        >
          <span class="contact-card__icons" aria-hidden="true">
            <Icon :name="link.icon" size="1.5rem" />
            <Icon name="lucide:arrow-up-right" size="1.125rem" />
          </span>
          <span class="contact-card__title">{{ link.label }}</span>
          <span v-if="link.description" class="contact-card__description">{{ link.description }}</span>
          <span v-if="link.external" class="sr-only">(opens in a new tab)</span>
        </a>
      </li>
    </ul>
  </div>
</template>
<style scoped>
.contact-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
  margin: 0;
  padding: 2.5rem 0 0;
  border-top: 1px solid var(--border);
  list-style: none;
}

.contact-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  height: 100%;
  padding: 1.75rem;
  border: 1px solid var(--border);
  border-top: 3px solid var(--primary);
  background: var(--card);
  color: inherit;
  text-decoration: none;
}

.contact-card:hover,
.contact-card:focus-visible {
  border-color: var(--primary);
}

.contact-card:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 3px;
}

.contact-card__icons {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 1.5rem;
  color: var(--primary);
}

.contact-card__title {
  font-size: 1.55rem;
  font-weight: 600;
}

.contact-card__description {
  color: var(--muted-foreground);
  overflow-wrap: anywhere;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (max-width: 900px) {
  .contact-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 600px) {
  .contact-grid { grid-template-columns: minmax(0, 1fr); }
  .contact-card { padding: 1.5rem; }
}
</style>
