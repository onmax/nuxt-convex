import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { afterAll, describe, expect, it } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'vue-convex-bundle-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** Builds an app that installs the plugin from `dist`, the way a consumer's bundler sees it. */
async function bundle(mode: 'production' | 'development'): Promise<string> {
  const entry = join(dir, `${mode}.js`)
  writeFileSync(entry, `import { createApp } from 'vue'\nimport { convexVue } from ${JSON.stringify(resolve('dist/index.mjs'))}\ncreateApp({}).use(convexVue, {}).mount('#app')\n`)
  const outDir = join(dir, `out-${mode}`)
  await build({
    configFile: false,
    logLevel: 'silent',
    mode,
    define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
    build: { outDir, minify: false, rollupOptions: { input: entry, external: [/^vue/, /^convex/, 'nostics'] } },
  })
  return readdirSync(join(outDir, 'assets')).map(file => readFileSync(join(outDir, 'assets', file), 'utf8')).join('\n')
}

describe('production bundle', () => {
  it('contains no DevTools code', async () => {
    const production = await bundle('production')
    expect(production).toContain('vue-convex')
    expect(production).not.toMatch(/devtools|setupConvexDevtools|addInspector/i)
  })

  it('loads the inspector in development', async () => {
    expect(await bundle('development')).toContain('addInspector')
  })
}, 60_000)
