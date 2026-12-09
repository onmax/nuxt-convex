import { defineEventHandler } from 'nuxt/server'
import { useConvexAuthServer } from '../internal/convex-auth'

/** `<basePath>/signin`, `<basePath>/refresh` and `<basePath>/signout`: Convex Auth keeps the refresh token in an httpOnly cookie */
export default defineEventHandler((event) => {
  const { req, url } = event
  const server = useConvexAuthServer(event)
  if (url.pathname.endsWith('/signin'))
    return server.convexProxyHandler(req)
  if (url.pathname.endsWith('/refresh'))
    return server.refreshHandler(req)
  return server.signOutHandler(req)
})
