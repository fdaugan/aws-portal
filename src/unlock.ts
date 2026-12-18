import type { Api } from './api/client.ts'

/**
 * `/unlock#<secret>`: the secret travels in the fragment, so it is never sent in a request line.
 * It is removed from the address bar before anything else happens.
 */
export async function handleUnlock(
  loc: Pick<Location, 'pathname' | 'hash'>,
  hist: History,
  a: Pick<Api, 'unlock'>,
): Promise<'not-unlock-page' | 'unlocked' | 'failed'> {
  if (loc.pathname !== '/unlock') return 'not-unlock-page'
  const secret = loc.hash.slice(1)
  hist.replaceState(null, '', '/')
  try {
    await a.unlock(secret)
    return 'unlocked'
  } catch {
    return 'failed'
  }
}
