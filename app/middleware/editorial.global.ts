export default defineNuxtRouteMiddleware(async () => {
  const nuxt = useNuxtApp()
  if (import.meta.client && nuxt.isHydrating && nuxt.payload.serverRendered) return
  await useCatalog().refresh()
})
