import type { H3Event } from 'h3'

export async function editorialGateway<T>(event: H3Event, path: string, body?: Record<string, unknown>): Promise<T> {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const base = useRuntimeConfig(event).apiUrl
  if (!base) throw createError({ statusCode: 503, statusMessage: 'Content service unavailable' })
  try {
    return await $fetch(base.replace(/\/$/, '') + '/' + path, {
      timeout: 8000,
      retry: 0,
      ...(body ? { method: 'POST', body } : {}),
    }) as T
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    if (status === 404) throw createError({ statusCode: 404, statusMessage: 'Content not found' })
    if (status === 400) throw createError({ statusCode: 400, statusMessage: 'Invalid request' })
    if (status === 429) throw createError({ statusCode: 429, statusMessage: 'Please wait before trying again' })
    throw createError({ statusCode: 503, statusMessage: 'Content service unavailable' })
  }
}
