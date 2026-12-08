// Speaks just enough of Convex's HTTP query protocol (`POST /api/query`) for SSR.
export default defineEventHandler(async (event) => {
  const { path } = await readBody<{ path: string }>(event)
  const token = getRequestHeader(event, 'authorization')?.replace('Bearer ', '')

  if (path === 'users:whoami')
    return { status: 'success', value: fakeTokenSubject(token) ?? 'anonymous', logLines: [] }
  return { status: 'error', errorMessage: `Unknown query ${path}`, logLines: [] }
})
