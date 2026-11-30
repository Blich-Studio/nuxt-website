import type { Catalog, Seo } from '~/types/editorial'
import type { MaybeRefOrGetter } from 'vue'

export function useCatalog() {
  const data = useState<Catalog | null>('editorial-catalog', () => null)
  const error = useState<boolean>('editorial-unavailable', () => false)
  const sequence = useState<number>('editorial-request-sequence', () => 0)
  async function refresh() {
    const current = ++sequence.value
    try {
      const catalog = await $fetch<Catalog>('/api/content')
      if (current !== sequence.value) return
      data.value = catalog
      error.value = false
    } catch {
      if (current !== sequence.value) return
      data.value = null
      error.value = true
    }
  }
  return { data, error, refresh }
}

export function useEditorialPage(slug: string) {
  const { data } = useCatalog()
  const page = computed(() => data.value?.pages.find(entry => entry.slug === slug))
  useEditorialSeo(() => page.value)
  return page
}

export function useEditorialSeo(entry: MaybeRefOrGetter<{ title?: string; name?: string; description?: string; introduction?: string; perex?: string; short_description?: string; seo?: Seo } | undefined>, article = false) {
  const { data } = useCatalog()
  const route = useRoute()
  const origin = useRuntimeConfig().public.siteOrigin
  const record = computed(() => toValue(entry))
  const defaults = computed(() => data.value?.settings?.seo)
  const title = computed(() => {
    const value = record.value
    const name = data.value?.settings?.name
    const heading = value?.seo?.title || value?.title || value?.name || defaults.value?.title
    return heading && name && heading !== name ? heading + ' | ' + name : heading || name
  })
  const description = computed(() => {
    const value = record.value
    return value?.seo?.description || value?.description || value?.introduction || value?.perex || value?.short_description
      || defaults.value?.description || data.value?.settings?.description
  })
  const canonical = computed(() => record.value?.seo?.canonicalUrl || origin + route.path)
  const image = computed(() => record.value?.seo?.socialImage?.url || defaults.value?.socialImage?.url)
  useSeoMeta({
    title, description, ogTitle: title, ogDescription: description, ogUrl: canonical,
    ogImage: image, twitterImage: image, twitterTitle: title, twitterDescription: description,
    twitterCard: () => image.value ? 'summary_large_image' : 'summary', ogSiteName: () => data.value?.settings?.name,
    ogType: article ? 'article' : 'website',
    robots: () => (record.value?.seo?.noIndex ?? defaults.value?.noIndex) ? 'noindex,follow' : undefined,
  })
  useHead(() => ({ link: [{ rel: 'canonical', href: canonical.value }] }))
}
