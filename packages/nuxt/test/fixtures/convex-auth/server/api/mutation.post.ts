// Fakes the mutations that Convex Auth's `convex/auth.ts` exports. `refresh-1` and `refresh-2` are live sessions.
export default defineEventHandler(async (event) => {
  const { path, args: [args] } = await readBody<{ path: string, args: [Record<string, string>] }>(event)
  const success = (value: unknown): object => ({ status: 'success', value, logLines: [] })

  switch (path) {
    case 'auth:signInWithUsernamePassword':
      return success(args.password === 'secret'
        ? { status: 'complete', tokens: fakeTokenBundle('refresh-1') }
        : { status: 'error', userError: { error: 'INVALID_CREDENTIALS' } })
    case 'auth:refreshSession':
      return success(['refresh-1', 'refresh-2'].includes(args.refreshToken)
        ? { kind: 'rotated', tokens: fakeTokenBundle('refresh-2') }
        : { kind: 'noSession' })
    case 'auth:signOut':
      return success(null)
    default:
      return { status: 'error', errorMessage: `Unknown mutation ${path}`, logLines: [] }
  }
})
