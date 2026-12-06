import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import * as h3 from 'h3'
import { vi } from 'vitest'

export interface GatewayCall {
  url: string
  path: string
  method: string
  body?: Record<string, unknown>
  headers: Record<string, string>
  /** Everything the website passed to the fetch call, to prove what it did not pass. */
  options: Record<string, unknown>
}

export type GatewayAnswer = { status?: number; data?: unknown; headers?: Record<string, string> } | Error

/**
 * Runs the real server route handlers on a loopback h3 app. Nitro's auto-imports
 * (h3, server/utils, $fetch, runtime config) are provided as globals, and the
 * gateway is a function the test controls.
 */
export async function startSite(
  routes: { method: 'get' | 'post' | 'patch' | 'delete'; path: string; module: string }[],
  gateway: (call: GatewayCall) => GatewayAnswer | Promise<GatewayAnswer>,
  config: Record<string, unknown> = {},
) {
  const calls: GatewayCall[] = []
  const runtimeConfig = { apiUrl: 'http://gateway.test', public: { siteOrigin: 'https://blichstudio.com' }, ...config }

  async function answer(url: string, options: Record<string, unknown> = {}) {
    const headers = Object.fromEntries(Object.entries((options.headers as Record<string, string>) || {})
      .map(([name, value]) => [name.toLowerCase(), value]))
    const call: GatewayCall = {
      url,
      path: url.replace('http://gateway.test/', ''),
      method: String(options.method || (options.body ? 'POST' : 'GET')),
      body: options.body as Record<string, unknown> | undefined,
      headers,
      options,
    }
    calls.push(call)
    const result = await gateway(call)
    if (result instanceof Error) throw result
    return { status: result.status ?? 200, _data: result.data, headers: new Headers(result.headers) }
  }
  const fetchStub = Object.assign(async (url: string, options?: Record<string, unknown>) => {
    const response = await answer(url, options)
    if (response.status >= 400) throw Object.assign(new Error('gateway error'), { statusCode: response.status, data: response._data })
    return response._data
  }, { raw: answer })

  for (const [name, value] of Object.entries(h3)) vi.stubGlobal(name, value)
  vi.stubGlobal('$fetch', fetchStub)
  vi.stubGlobal('useRuntimeConfig', () => runtimeConfig)
  for (const utils of ['reader-session', 'reader-gateway', 'editorial-gateway']) {
    const module = await import(`../../server/utils/${utils}.ts`) as Record<string, unknown>
    for (const [name, value] of Object.entries(module)) vi.stubGlobal(name, value)
  }

  const router = h3.createRouter()
  for (const route of routes) {
    const handler = (await import(/* @vite-ignore */ route.module) as { default: h3.EventHandler }).default
    router[route.method](route.path, handler)
  }
  const app = h3.createApp()
  app.use(router)
  const server: Server = createServer(h3.toNodeListener(app))
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    origin,
    host: origin.replace('http://', ''),
    calls,
    request: (path: string, init: RequestInit = {}) => fetch(origin + path, init),
    async close() {
      vi.unstubAllGlobals()
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    },
  }
}
