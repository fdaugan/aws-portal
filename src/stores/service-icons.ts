import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { SERVICES } from '../../shared/services.ts'
import { isSvgDocument, type LoadedIcons, SERVICE_ICON_FILES, serviceOfLink } from '../domain/service-icons.ts'

/** The service icons read from AWS's icon package: `{ source, icons: { <service id>: <svg text> } }`. Not a setting. */
export const SERVICE_ICONS_KEY = 'aws-sessions:service-icons'

/** The valid icons of a stored value; anything unreadable means none. */
function stored(): LoadedIcons {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SERVICE_ICONS_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return { icons: {} }
    const { source, icons } = value as { source?: unknown; icons?: unknown }
    const kept: Record<string, string> = {}
    if (typeof icons === 'object' && icons !== null) {
      for (const [id, svg] of Object.entries(icons)) {
        if (id in SERVICE_ICON_FILES && typeof svg === 'string' && isSvgDocument(svg)) kept[id] = svg
      }
    }
    return { ...(typeof source === 'string' && source ? { source } : {}), icons: kept }
  } catch {
    return { icons: {} }
  }
}

/** The official icons of the catalog services, as the user loaded them in Settings; each link gets its service's. */
export const useServiceIconsStore = defineStore('serviceIcons', () => {
  const initial = stored()
  const source = ref<string | undefined>(initial.source)
  const icons = ref<Record<string, string>>(initial.icons)
  const count = computed(() => Object.keys(icons.value).length)
  const total = SERVICES.length
  const urls = computed(
    () =>
      new Map(Object.entries(icons.value).map(([id, svg]) => [id, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`])),
  )

  /** Keeps these icons in place of the ones before; throws, changing nothing, when the browser cannot store them. */
  function replace(loaded: LoadedIcons) {
    try {
      localStorage.setItem(SERVICE_ICONS_KEY, JSON.stringify({ source: loaded.source, icons: loaded.icons }))
    } catch {
      throw new Error('The service icons could not be kept: the browser storage is full or unavailable.')
    }
    source.value = loaded.source
    icons.value = { ...loaded.icons }
  }

  function remove() {
    source.value = undefined
    icons.value = {}
    try {
      localStorage.removeItem(SERVICE_ICONS_KEY)
    } catch {
      // Storage unavailable: nothing was kept there.
    }
  }

  /** The icon of a link's service, as an image URL; undefined without one. */
  function urlFor(linkService: string): string | undefined {
    const service = serviceOfLink(linkService)
    return service ? urls.value.get(service.id) : undefined
  }

  return { source, icons, count, total, replace, remove, urlFor }
})
