import process from 'node:process'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxt/icon'],
  css: ['~/assets/styles/main.scss'],

  icon: {
    serverBundle: { collections: ['lucide', 'simple-icons'] },
  },

  app: {
    head: {
      meta: [
        { name: 'theme-color', content: '#161914' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
        { rel: 'apple-touch-icon', href: '/apple-icon.png' },
        {
          rel: 'alternate',
          type: 'application/rss+xml',
          href: '/feed.xml',
        },
        // Google Fonts
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        {
          rel: 'preconnect',
          href: 'https://fonts.gstatic.com',
          crossorigin: '',
        },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Space+Grotesk:wght@400;500;600;700&display=swap',
        },
      ],
      htmlAttrs: {
        lang: 'en',
      },
    },
  },

  routeRules: {
    '/play': { redirect: { to: '/projects', statusCode: 301 } },
    '/motion': { redirect: { to: '/projects', statusCode: 301 } },
    '/sound': { redirect: { to: '/projects', statusCode: 301 } },
    '/party': { redirect: { to: '/contact', statusCode: 301 } },
  },
  runtimeConfig: {
    // Server-side only (used by proxy)
    apiUrl: process.env.NUXT_API_URL || process.env.NUXT_PUBLIC_API_URL || '',
    public: {
      // Client-side accessible
      siteOrigin: process.env.NUXT_PUBLIC_SITE_ORIGIN || 'https://blichstudio.com',
      // Reader sign-in. Public values, not secrets; set at run time by
      // NUXT_PUBLIC_FIREBASE_*. While any is empty the site offers no Sign in.
      firebaseApiKey: '',
      firebaseAuthDomain: '',
      firebaseProjectId: '',
    },
  },
})
