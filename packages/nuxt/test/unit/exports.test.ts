import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getPackageExportsManifest } from 'vitest-package-exports'
import yaml from 'yaml'

function exportedTypeNames(source: string): string[] {
  const names: string[] = []
  for (const match of source.matchAll(/export\s+type\s*\{([^}]+)\}/g)) {
    for (const part of match[1]!.split(',')) {
      const cleaned = part.trim()
      if (!cleaned)
        continue
      names.push(cleaned.split(/\s+as\s+/).at(-1)!.trim())
    }
  }
  return names
}

describe('exports-snapshot', async () => {
  it('module exports', async () => {
    const manifest = await getPackageExportsManifest({ importMode: 'dist' })
    await expect(yaml.stringify(manifest.exports)).toMatchFileSnapshot('./exports/module.yaml')
  })

  it('re-exports every type from vue-convex root, advanced, and storage entries', () => {
    const vueEntries = ['../vue/src/index.ts', '../vue/src/advanced.ts', '../vue/src/storage.ts']
    const expected = vueEntries.flatMap(file => exportedTypeNames(readFileSync(resolve(process.cwd(), file), 'utf8'))).sort()
    const nuxtTypes = exportedTypeNames(readFileSync(resolve(process.cwd(), 'src/types/index.ts'), 'utf8'))

    for (const name of expected)
      expect(nuxtTypes, `nuxt-convex is missing type export ${name}`).toContain(name)
  })
})
