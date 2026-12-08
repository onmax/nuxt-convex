import { defineConfig } from 'tsdown'

const shared = {
  dts: true,
  deps: { alwaysBundle: ['nostics'] },
  external: ['vue', 'convex', 'convex/browser', 'convex/server', /^@convex-dev\/auth/],
}

export default defineConfig([
  // One ESM build, so `vue-convex/auth` shares its chunks, and the runtime's injection keys, with `vue-convex`
  { ...shared, entry: ['src/index.ts', 'src/advanced.ts', 'src/storage.ts', 'src/auth.ts'], format: ['esm'], clean: true },
  // @convex-dev/auth is ESM-only, so `vue-convex/auth` has no CommonJS build
  { ...shared, entry: ['src/index.ts', 'src/advanced.ts', 'src/storage.ts'], format: ['cjs'] },
])
