import type { H3Event } from 'h3'

/**
 * Reads from the gateway as nobody: no token, no cookie, no header of any kind.
 * Note: it can only read. The site's one write is a signed-in reader's comment,
 * which has its own route under `server/api/reader/` and its own helper.
 */
export async function editorialGateway<T>(event: H3Event, path: string): Promise<T> {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const base = useRuntimeConfig(event).apiUrl
  if (!base) throw createError({ statusCode: 503, statusMessage: 'Content service unavailable' })
  try {
    return await $fetch(base.replace(/\/$/, '') + '/' + path, {
      timeout: 8000,
      retry: 0,
    }) as T
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    if (status === 404) throw createError({ statusCode: 404, statusMessage: 'Content not found' })
    if (status === 400) throw createError({ statusCode: 400, statusMessage: 'Invalid request' })
    if (status === 429) throw createError({ statusCode: 429, statusMessage: 'Please wait before trying again' })
    throw createError({ statusCode: 503, statusMessage: 'Content service unavailable' })
  }
}
