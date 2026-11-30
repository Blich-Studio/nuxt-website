import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function files(path: string): string[] {
  return readdirSync(path, { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? files(join(path, entry.name)) : join(path, entry.name))
}

const runtime = [...files('app'), ...files('server'), 'nuxt.config.ts']
  .filter(path => /\.(ts|vue|js|mjs)$/.test(path))

describe('production editorial boundaries', () => {
  it('keeps test, migration and local editorial content sources outside runtime imports', () => {
    const sourceImport = /(?:from\s+|import\s*(?:\(\s*)?|require\s*\(\s*)['"][^'"]*(?:(?:^|[/.])(?:fixtures?|migrations?|editorial-import|seeds?|mocks?|tests?)(?:[/.-]|$)|\.(?:mdx?|ya?ml|json)(?:\?|$))[^'"]*['"]/i
    for (const path of runtime) expect(readFileSync(path, 'utf8'), path).not.toMatch(sourceImport)
  })

  it('uses parameterized detail routes and keeps public account routes absent', () => {
    const details = files('app/pages').filter(path => /^app\/pages\/(projects|blog|series)\/.+\.vue$/.test(path))
    for (const path of details) expect(path).toMatch(/\/(?:index|\[[^\]]+\])\.vue$/)
    expect(files('server/api').some(path => /\/(?:auth|_proxy)\//.test(path))).toBe(false)
  })
})
