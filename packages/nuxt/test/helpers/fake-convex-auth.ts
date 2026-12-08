import { Buffer } from 'node:buffer'

const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

/** An unsigned JWT: Convex Auth's server code only decodes it, and this fake backend trusts it */
export function fakeAccessToken(sub: string, expiresIn = 3600): string {
  return `${encode({ alg: 'none' })}.${encode({ sub, exp: Math.floor(Date.now() / 1000) + expiresIn })}.signature`
}

export function fakeTokenSubject(token: string | undefined): string | null {
  const payload = token?.split('.')[1]
  return payload ? JSON.parse(Buffer.from(payload, 'base64url').toString()).sub : null
}

export function fakeTokenBundle(refreshToken: string): { accessToken: string, refreshToken: string, refreshTokenExpiresAt: number, userId: string } {
  return { accessToken: fakeAccessToken('user-1'), refreshToken, refreshTokenExpiresAt: Date.now() + 86_400_000, userId: 'user-1' }
}
