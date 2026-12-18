import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { SessionId } from '../../shared/api-types.ts'

/** Below this width the side navigation starts closed and opens over the page. */
export const NAVIGATION_BREAKPOINT = 1280
/** Whether the side navigation was collapsed on a wide screen: 'collapsed' or 'expanded'. */
export const NAVIGATION_KEY = 'aws-sessions:navigation'

const wideQuery = () =>
  typeof window === 'undefined' || !window.matchMedia ? undefined : window.matchMedia(`(min-width: ${NAVIGATION_BREAKPOINT}px)`)

const collapsedBefore = () => {
  try {
    return localStorage.getItem(NAVIGATION_KEY) === 'collapsed'
  } catch {
    return false
  }
}

/** Filters and layout of the current page; only the wide-screen navigation choice is kept. */
export const useViewStore = defineStore('view', () => {
  const query = ref('')
  const ouNode = ref<string | undefined>()
  /** In the all-sessions list, the session whose accounts (or OU `ouNode`) are shown. */
  const ouSession = ref<SessionId | undefined>()
  /** Only the accounts with this tag. */
  const tag = ref<string | undefined>()
  const media = wideQuery()
  const wide = ref(media?.matches ?? true)
  const navigationOpen = ref(wide.value && !collapsedBefore())

  /** Opens or closes the navigation; on a wide screen the choice is remembered. */
  function setNavigationOpen(open: boolean) {
    navigationOpen.value = open
    if (!wide.value) return
    try {
      localStorage.setItem(NAVIGATION_KEY, open ? 'expanded' : 'collapsed')
    } catch {
      // Storage unavailable: the choice lasts until the page is reloaded.
    }
  }

  // Narrowing closes the overlay; widening brings back the panel as it was left.
  media?.addEventListener('change', (e) => {
    wide.value = e.matches
    navigationOpen.value = e.matches && !collapsedBefore()
  })

  /** Shows every account of the list again (the text filter aside). */
  function clearScope() {
    ouNode.value = undefined
    ouSession.value = undefined
    tag.value = undefined
  }

  return { query, ouNode, ouSession, tag, wide, navigationOpen, setNavigationOpen, clearScope }
})
