import type { AccountWithRoles, SessionId } from '../../shared/api-types.ts'
import { api as defaultApi, type Api } from '../api/client.ts'
import type { AccountLink } from '../domain/links.ts'
import { resolveDestination, resolveOneClickRole } from '../domain/resolve.ts'
import { useSettingsStore } from '../stores/settings.ts'
import { useNotify } from './useNotify.ts'

export interface OpenConsoleDeps {
  api: Pick<Api, 'console'>
  open: (url: string, target: string) => Window | null
  notify: (text: string, color?: 'error') => void
  sleep: (ms: number) => Promise<void>
}

/**
 * Time given to the sign-out page before the tab moves on to the sign-in URL. The page is cross-origin, so
 * its load cannot be observed; AWS answered the sign-out in about 0.3 s when measured.
 */
export const LOGOUT_SETTLE_MS = 1500

export type OpenResult = 'opened' | 'choose-role' | 'blocked' | 'failed'

export function useOpenConsole(deps: Partial<OpenConsoleDeps> = {}) {
  const settings = useSettingsStore()
  const api = deps.api ?? defaultApi
  const open = deps.open ?? ((url: string, target: string) => window.open(url, target))
  const notify = deps.notify ?? useNotify().notify
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))

  /**
   * Opens the console in a new tab, on `page` if given (its region falling back to the default ones), else on the
   * default page. The tab is opened before any await so pop-up blockers allow it.
   */
  async function openConsole(
    sessionId: SessionId,
    account: AccountWithRoles,
    roleName?: string,
    page?: { service: string; region?: string },
  ): Promise<OpenResult> {
    const prefs = settings.accountPrefs(sessionId, account.accountId)
    const global = settings.settings.global
    const role = roleName ?? resolveOneClickRole(account.roles, prefs, global.defaultRoleName)
    if (!role) return 'choose-role'
    const defaults = resolveDestination(prefs, global)
    const region = page ? (page.region ?? defaults.region) : defaults.region
    const destination = { ...(region ? { region } : {}), ...(page ? { service: page.service } : defaults.service ? { service: defaults.service } : {}) }

    const tab = open('', '_blank')
    if (!tab) {
      notify('Pop-up blocked: allow pop-ups for 127.0.0.1:47820', 'error')
      return 'blocked'
    }
    try {
      const { url, logoutUrl } = await api.console({
        sessionId,
        accountId: account.accountId,
        roleName: role,
        ...destination,
        logoutFirst: global.logoutFirst,
      })
      if (logoutUrl) {
        // The tab keeps its opener here: a browser lets a page navigate a cross-origin tab only if it opened
        // it, so severing the link would strand the tab on the sign-out page.
        tab.location.href = logoutUrl
        await sleep(LOGOUT_SETTLE_MS)
      } else {
        tab.opener = null
      }
      tab.location.href = url
      settings.recordOpen(sessionId, account.accountId, role)
      return 'opened'
    } catch (e) {
      tab.close()
      notify(e instanceof Error ? e.message : String(e), 'error')
      return 'failed'
    }
  }

  /**
   * Opens a saved link: with its role while the account grants it, else with the one-click role; 'choose-role' when
   * there is neither, for the caller to ask.
   */
  async function openLink(sessionId: SessionId, account: AccountWithRoles, link: AccountLink): Promise<OpenResult> {
    const role = link.roleName && account.roles.includes(link.roleName) ? link.roleName : undefined
    return openConsole(sessionId, account, role, link)
  }

  return { openConsole, openLink }
}
