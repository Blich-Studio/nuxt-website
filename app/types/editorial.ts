export interface Media { url: string; alt: string; caption?: string }
export interface Seo { title?: string; description?: string; socialImage?: Media; canonicalUrl?: string; noIndex?: boolean }
export interface Link { label: string; url: string; description?: string }
export interface EditorialPage {
  slug: string
  title: string
  eyebrow?: string
  introduction?: string
  body?: string
  cover?: Media
  sections: { title: string; body: string }[]
  actions: Link[]
  seo: Seo
}
export interface Settings {
  name: string
  tagline?: string
  description?: string
  footer_title?: string
  footer_description?: string
  contact_email?: string
  links: Link[]
  logo?: Media
  seo: Seo
}
export interface Taxonomy { id: string; slug: string; name: string; description: string; seo?: Seo; cover?: Media }
export interface Entry {
  id: string
  slug: string
  title: string
  cover?: Media
  cover_image_url?: string
  featured: boolean
  published_at?: string
  updated_at?: string
  seo: Seo
}
export interface EditorialArticle extends Entry {
  perex: string
  read_time: number
  project_ids: string[]
  tag_ids: string[]
  category_id?: string
  series_id?: string
  series_order?: number
}
export interface EditorialProject extends Entry {
  short_description?: string
  type: string
  lifecycle?: string
  target?: number
  challenge_id?: string
  challenge_order?: number
  technologies: string[]
}
export interface Build {
  id: string
  version: string
  platform: string
  released_at?: string
  playable_url?: string
  download_url?: string
  release_notes?: string
}
export interface ProjectDetail {
  description: string
  github_url?: string
  external_url?: string
  itchio_url?: string
  steam_url?: string
  youtube_url?: string
  video_url?: string
  gallery_urls?: string[]
  screenshots?: Media[]
  objectives: string[]
  genres: string[]
  started_at?: string
  released_at?: string
  builds: Build[]
}
export interface ArticleDetail { content: string; author?: string }
export interface Catalog {
  settings: Settings | null
  pages: EditorialPage[]
  categories: Taxonomy[]
  series: Taxonomy[]
  tags: Taxonomy[]
  articles: EditorialArticle[]
  projects: EditorialProject[]
}
