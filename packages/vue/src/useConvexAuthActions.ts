import type { ClientView } from '@convex-dev/auth/ssr'
import type { FunctionArgs, FunctionReference, FunctionReturnType } from 'convex/server'
import type { Ref } from 'vue'
import type { ConvexOauthError, ConvexOauthProvider, SignInMutation } from './internal/convexAuth'
import { hasInjectionContext, inject, readonly } from 'vue'
import { CONVEX_AUTH_KEY } from './internal/convexAuth'
import { errors } from './internal/diagnostics'

// Same key as Convex Auth's React hooks, so a link sent from either opens in both
const MAGIC_LINK_SECRET_KEY = '__convexAuthEmailMagicLinkSecret'

type SendMagicLinkMutation = FunctionReference<'mutation', 'public', { email: string }, { success: true, browserSecret: string } | { success: false, userError: unknown }>

export type SendMagicLinkResult
  = | { success: true }
    | { success: false, userError: unknown }

export type SignInWithMagicLinkResult<Mutation extends SignInMutation>
  = | ClientView<FunctionReturnType<Mutation>>
    | { status: 'error', userError: { error: 'MISSING_SECRET' } }

export interface UseConvexAuthActionsReturn {
  /**
   * Runs a Convex Auth sign-in mutation, such as `api.auth.signInWithEmailPassword`, and stores the
   * session it mints. Resolves to the mutation's result; check `status` for `'complete'` or `'error'`.
   */
  signIn: <Mutation extends SignInMutation>(fn: Mutation, args: FunctionArgs<Mutation>) => Promise<ClientView<FunctionReturnType<Mutation>>>
  /** Revokes the session on the server and clears it locally. */
  signOut: () => Promise<void>
  /** Sends a magic link and remembers the browser secret the link needs to sign in on this browser. */
  sendMagicLink: (fn: SendMagicLinkMutation, args: { email: string }) => Promise<SendMagicLinkResult>
  /** Signs in with the `emailCode` from a magic link opened in the browser that requested it. */
  signInWithMagicLink: <Mutation extends SignInMutation>(fn: Mutation, args: { emailCode: string }) => Promise<SignInWithMagicLinkResult<Mutation>>
  /**
   * Starts an OAuth sign-in and navigates to the provider. The redirect back is finished
   * when the page loads; failures land in `oauthError`.
   */
  signInWithOauth: (provider: ConvexOauthProvider, options?: { redirectTo?: string }) => Promise<void>
  /** Why the last OAuth sign-in failed, or `null`. */
  oauthError: Readonly<Ref<ConvexOauthError | null>>
}

/** Sign-in and sign-out actions for Convex Auth. Needs `convexVueAuth` from `vue-convex/auth`. */
export function useConvexAuthActions(): UseConvexAuthActionsReturn {
  if (!hasInjectionContext())
    throw errors.VUE_CONVEX_R0001()
  const session = inject(CONVEX_AUTH_KEY, null)
  if (!session)
    throw errors.VUE_CONVEX_R0010()
  const { client, secrets } = session

  return {
    signIn: session.signIn,
    signOut: client.signOut,
    async sendMagicLink(fn, args) {
      const result = await session.mutation(fn, args)
      if (!result.success)
        return result
      await secrets.set(MAGIC_LINK_SECRET_KEY, result.browserSecret)
      return { success: true }
    },
    async signInWithMagicLink(fn, { emailCode }) {
      const browserSecret = await secrets.get(MAGIC_LINK_SECRET_KEY)
      if (!browserSecret)
        return { status: 'error', userError: { error: 'MISSING_SECRET' } }
      // SAFETY: Convex Auth's magic-link sign-in mutations take `{ emailCode, browserSecret }`.
      const result = await client.withSignInPending(() => session.signIn(fn, { emailCode, browserSecret } as FunctionArgs<typeof fn>))
      if (result.status === 'complete')
        await secrets.remove(MAGIC_LINK_SECRET_KEY)
      return result
    },
    async signInWithOauth(provider, options) {
      const redirect = await session.startOauth(provider, options?.redirectTo ?? window.location.href)
      window.location.href = redirect.toString()
    },
    oauthError: readonly(session.oauthError),
  }
}
