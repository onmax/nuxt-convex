import type { AuthCookieOptions, CookieStore, ExposedSignInFn, RefreshSessionFn, SignOutFn } from '@convex-dev/auth/ssr'
import type { ConvexPublicRuntimeConfig } from '../../../types/config'
import type { ConvexServerEvent } from './token'
import { createServerAuthChecker, ServerAuthSession, setupConvexAuthServer } from '@convex-dev/auth/ssr'
import { ConvexHttpClient } from 'convex/browser'
import { makeFunctionReference } from 'convex/server'
import { deleteCookie, getCookie, getRequestProtocol, setCookie, useRuntimeConfig } from 'nuxt/server'

type AnyEvent = any

// Convex Auth's setup exports these from `convex/auth.ts`
// SAFETY: the names point at the `refreshSession` and `signOut` mutations that `setupConvexAuth` returns.
const refreshSession = makeFunctionReference<'mutation'>('auth:refreshSession') as RefreshSessionFn
// SAFETY: as above.
const signOut = makeFunctionReference<'mutation'>('auth:signOut') as SignOutFn
const isAuthenticated = makeFunctionReference<'query', Record<string, never>, boolean>('auth:isAuthenticated')

type ConvexAuthServer = ReturnType<typeof setupConvexAuthServer>
const servers = new Map<boolean, ConvexAuthServer>()
let client: ConvexHttpClient | undefined

function config(): ConvexPublicRuntimeConfig {
  // SAFETY: the module writes `public.convex` from resolveConvexOptions() before it registers the Convex Auth runtime.
  return useRuntimeConfig().public.convex as ConvexPublicRuntimeConfig
}

function cookieOptions(event: ConvexServerEvent): AuthCookieOptions {
  // SAFETY: both event shapes carry the `req` and `url` getRequestProtocol reads; their types differ between Nitro versions.
  return { secure: getRequestProtocol(event as AnyEvent) === 'https' }
}

/** The sign-in, refresh and sign-out handlers, built once per cookie `secure` flag */
export function useConvexAuthServer(event: ConvexServerEvent): ConvexAuthServer {
  const options = cookieOptions(event)
  let server = servers.get(options.secure)
  if (!server) {
    const { url, auth } = config()
    server = setupConvexAuthServer({
      convexUrl: url,
      refreshSession,
      signOut,
      // SAFETY: the app lists functions that return Convex Auth's sign-in envelope; the proxy only compares their names.
      signIn: (auth.signIn ?? []).map(name => makeFunctionReference<'mutation'>(name) as ExposedSignInFn),
      allowedOrigins: auth.allowedOrigins,
      cookieOptions: options,
    })
    servers.set(options.secure, server)
  }
  return server
}

/** The request's access token from the Convex Auth cookies, refreshed and rewritten when it's about to expire */
export async function getConvexAuthToken(event: ConvexServerEvent): Promise<string | null> {
  // SAFETY: both event shapes carry the request and response the cookie helpers read and write.
  const target = event as AnyEvent
  const cookies: CookieStore = {
    get: name => getCookie(target, name),
    set: (name, value, options) => setCookie(target, name, value, options),
    delete: (name, options) => deleteCookie(target, name, options),
  }
  client ??= new ConvexHttpClient(config().url)
  const session = new ServerAuthSession({
    refreshSession: refreshToken => client!.mutation(refreshSession, { refreshToken }),
    cookies,
    cookieOptions: cookieOptions(event),
  })
  const token = await session.getToken()
  if (!token)
    return null

  const checkSession = createServerAuthChecker({ convexUrl: config().url, isAuthenticated })
  return await checkSession(token) ? token : null
}
