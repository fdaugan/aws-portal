import { computed } from 'vue'
import type { SessionId } from '../../shared/api-types.ts'
import {
  buildAccountViews,
  buildOuTree,
  buildSessionsTree,
  favoriteViews,
  matchesFilter,
  mergeRecents,
  recentItems,
  sortViews,
  tagCounts,
} from '../domain/listing.ts'
import { MAX_RECENTS, emptySession, type SessionSettings } from '../domain/settings-schema.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useSettingsStore } from '../stores/settings.ts'
import { useViewStore } from '../stores/view.ts'

/** Accounts of the selected session, or of every session in the all-sessions list, joined with the user's settings. */
export function useAccountViews() {
  const aws = useAwsStore()
  const settings = useSettingsStore()
  const view = useViewStore()

  const sessionId = computed(() => aws.currentSession?.id)
  // Read-only access: settings.session() would create an entry while rendering.
  const settingsOf = (id: SessionId | undefined): SessionSettings =>
    (id && settings.settings.sessions[id]) || emptySession()
  const sessionSettings = computed(() => settingsOf(sessionId.value))
  const allSessions = computed(() => aws.allSessions)

  /** One group per session the list covers. */
  const groups = computed(() => {
    const scope = allSessions.value ? aws.sessions : aws.currentSession ? [aws.currentSession] : []
    return scope.map((s) => {
      const owner = { id: s.id, name: s.name }
      const sessionSettings = settingsOf(s.id)
      return { session: owner, settings: sessionSettings, views: buildAccountViews(aws.accountsOf(s.id), sessionSettings, owner) }
    })
  })
  const views = computed(() => groups.value.flatMap((g) => g.views))
  const filter = computed(() => ({
    query: view.query,
    ouNode: view.ouNode,
    ouSession: allSessions.value ? view.ouSession : undefined,
    withSession: allSessions.value,
    tag: view.tag,
  }))
  const filtering = computed(() => !!view.query.trim() || !!view.ouNode || !!filter.value.ouSession || !!view.tag)
  const filtered = computed(() =>
    sortViews(
      views.value.filter((v) => matchesFilter(v, filter.value)),
      settings.settings.global.sortMode,
    ),
  )
  const favorites = computed(() => favoriteViews(views.value))
  const recents = computed(() => mergeRecents(groups.value.map((g) => recentItems(g.settings, g.views)), MAX_RECENTS))
  const tags = computed(() => tagCounts(views.value))
  const tree = computed(() => (allSessions.value ? buildSessionsTree(groups.value) : buildOuTree(views.value)))

  return { sessionId, sessionSettings, allSessions, groups, views, filtering, filtered, favorites, recents, tree, tags }
}
