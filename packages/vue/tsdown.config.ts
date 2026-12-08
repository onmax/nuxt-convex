import { defineConfig } from 'tsdown'

const shared = {
  dts: true,
  deps: { alwaysBundle: ['nostics'] },
  external: ['vue', 'convex', 'convex/browser', 'convex/server', /^@convex-dev\/auth/],
}

export default defineConfig([
  { ...shared, entry: ['src/index.ts', 'src/advanced.ts', 'src/storage.ts'], format: ['esm', 'cjs'], clean: true },
  // @convex-dev/auth is ESM-only, so this entry is too
  { ...shared, entry: ['src/auth.ts'], format: ['esm'] },
])
