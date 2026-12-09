type CspDirectives = Record<string, string | string[] | boolean>

export interface ConvexCspConfig {
  url?: string
  siteUrl?: string
  storage?: boolean
}

/** Origins the browser contacts: https/wss (or http/ws) of the deployment, plus an explicit HTTP actions origin */
export function resolveConvexCspOrigins(config: ConvexCspConfig): { connect: string[], media: string[] } {
  const connect: string[] = []
  const media: string[] = []

  if (config.url) {
    const url = parseUrl(config.url)
    if (url) {
      connect.push(url.origin, `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`)
      // Stored files are served from `<deployment>/api/storage/<id>`
      if (config.storage)
        media.push(url.origin)
    }
  }
  const site = config.siteUrl ? parseUrl(config.siteUrl) : undefined
  if (site)
    connect.push(site.origin)

  return { connect, media }
}

function parseUrl(value: string): URL | undefined {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : undefined
  }
  catch {}
}

function toSources(value: string | string[] | boolean | undefined): string[] | undefined {
  if (typeof value === 'string')
    return value.split(/\s+/).filter(Boolean)
  return Array.isArray(value) ? value : undefined
}

function append(csp: CspDirectives, directive: string, origins: string[]): void {
  if (!origins.length || csp[directive] === true)
    return
  const current = toSources(csp[directive]) ?? toSources(csp['default-src'])
  if (current)
    csp[directive] = [...new Set([...current, ...origins])]
}

/** Extend a route's effective CSP without introducing restrictions on unrestricted sources. */
export function addConvexCspOrigins(csp: CspDirectives | false | undefined, config: ConvexCspConfig): void {
  if (!csp)
    return
  const { connect, media } = resolveConvexCspOrigins(config)
  append(csp, 'connect-src', connect)
  append(csp, 'img-src', media)
  append(csp, 'media-src', media)
}
