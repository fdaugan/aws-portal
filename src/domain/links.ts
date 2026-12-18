import { isRegionName } from '../../shared/regions.ts'

/** A console page saved on an account: a catalog service, a console path, or what a console URL became. */
export interface AccountLink {
  label: string
  service: string
  region?: string
  /** The role to open it with; else the account's one-click role. */
  roleName?: string
}

export const MAX_LINK_LABEL = 60
/** As much as the local server accepts. */
export const MAX_LINK_PATH = 2000

// The console hosts of the partitions, with or without a region (eu-west-1.console.aws.amazon.com), and with the
// account first in the multi-session console (111111111111-ab12cd34.eu-west-1.console.aws.amazon.com).
const CONSOLE_HOST = /^((?:[a-z0-9-]+\.)*)console\.(?:aws\.amazon\.com|amazonaws-us-gov\.com|amazonaws\.cn)$/

/** The path and region of an https console URL; undefined for any other text. */
export function parseConsoleUrl(text: string): { service: string; region?: string } | undefined {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return undefined
  }
  const host = CONSOLE_HOST.exec(url.hostname)
  if (url.protocol !== 'https:' || !host) return undefined
  const fromHost = host[1]!.split('.').find(isRegionName)
  const fromQuery = url.searchParams.get('region') ?? undefined
  url.searchParams.delete('region')
  const query = url.searchParams.toString()
  const service = `${url.pathname.replace(/^\/+/, '')}${query ? `?${query}` : ''}${url.hash}`
  const region = fromQuery && isRegionName(fromQuery) ? fromQuery : fromHost
  return { service, ...(region ? { region } : {}) }
}

/** A link as stored: trimmed, a console URL turned into path and region (a region chosen by hand wins); undefined when unusable. */
export function normalizeLink(raw: { label?: unknown; service?: unknown; region?: unknown; roleName?: unknown }): AccountLink | undefined {
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const label = text(raw.label)
  let service = text(raw.service)
  let region = text(raw.region) || undefined
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(service)) {
    const parsed = parseConsoleUrl(service)
    if (!parsed) return undefined
    service = parsed.service
    region ??= parsed.region
  }
  if (!label || label.length > MAX_LINK_LABEL || !service || service.length > MAX_LINK_PATH) return undefined
  if (region && !isRegionName(region)) region = undefined
  const roleName = text(raw.roleName) || undefined
  return { label, service, ...(region ? { region } : {}), ...(roleName ? { roleName } : {}) }
}

/** The usable links of a stored or imported value. */
export function cleanLinks(value: unknown): AccountLink[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => (typeof item === 'object' && item !== null ? (normalizeLink(item) ?? []) : []))
}
