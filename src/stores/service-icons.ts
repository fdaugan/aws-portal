import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { SERVICES } from '../../shared/services.ts'
import {
  awsIconLabel,
  isAwsIconFile,
  isSvgDocument,
  type LoadedIcons,
  SERVICE_ICON_FILES,
  serviceOfLink,
} from '../domain/service-icons.ts'

/**
 * AWS's icons, as downloaded or read from a folder: `{ version: 2, source, icons: { <file name>: <svg text> } }`.
 * Not a setting. The first version kept only the catalog's icons, by service id (`{ source, icons: { s3: … } }`).
 */
export const SERVICE_ICONS_KEY = 'aws-sessions:service-icons'

/** The valid icons of a stored value, by file name; anything unreadable means none. */
function stored(): LoadedIcons {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SERVICE_ICONS_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return { icons: {} }
    const { version, source, icons } = value as { version?: unknown; source?: unknown; icons?: unknown }
    const kept: Record<string, string> = {}
    if (typeof icons === 'object' && icons !== null) {
      for (const [key, svg] of Object.entries(icons)) {
        // The first version's keys are service ids: each one's icon has its file name in the table of link icons.
        const name = version === 2 ? key : Object.hasOwn(SERVICE_ICON_FILES, key) ? SERVICE_ICON_FILES[key]! : ''
        if (isAwsIconFile(name) && typeof svg === 'string' && isSvgDocument(svg)) kept[name] = svg
      }
    }
    return { ...(typeof source === 'string' && source ? { source } : {}), icons: kept }
  } catch {
    return { icons: {} }
  }
}

const dataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

/** AWS's official icons, as the user got them in Settings: each link gets its service's, and accounts may pick any. */
export const useServiceIconsStore = defineStore('serviceIcons', () => {
  const initial = stored()
  const source = ref<string | undefined>(initial.source)
  const icons = ref<Record<string, string>>(initial.icons)
  const count = computed(() => Object.keys(icons.value).length)
  const serviceTotal = SERVICES.length
  const serviceCount = computed(() => Object.values(SERVICE_ICON_FILES).filter((name) => Object.hasOwn(icons.value, name)).length)
  /** The file names, in the order of their readable names. */
  const names = computed(() =>
    Object.keys(icons.value)
      .map((name) => ({ name, label: awsIconLabel(name).toLowerCase() }))
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((i) => i.name),
  )
  const urls = new Map<string, string>()

  /** Keeps these icons in place of the ones before; throws, changing nothing, when the browser cannot store them. */
  function replace(loaded: LoadedIcons) {
    try {
      localStorage.setItem(SERVICE_ICONS_KEY, JSON.stringify({ version: 2, source: loaded.source, icons: loaded.icons }))
    } catch {
      throw new Error('The service icons could not be kept: the browser storage is full or unavailable.')
    }
    urls.clear()
    source.value = loaded.source
    icons.value = { ...loaded.icons }
  }

  function remove() {
    urls.clear()
    source.value = undefined
    icons.value = {}
    try {
      localStorage.removeItem(SERVICE_ICONS_KEY)
    } catch {
      // Storage unavailable: nothing was kept there.
    }
  }

  /** An icon, by its file name, as an image URL; undefined when it isn't loaded. */
  function urlOf(fileName: string): string | undefined {
    if (!Object.hasOwn(icons.value, fileName)) return undefined
    let url = urls.get(fileName)
    if (url === undefined) {
      url = dataUrl(icons.value[fileName]!)
      urls.set(fileName, url)
    }
    return url
  }

  /** The icon of a link's service, as an image URL; undefined without one. */
  function urlFor(linkService: string): string | undefined {
    const service = serviceOfLink(linkService)
    return service ? urlOf(SERVICE_ICON_FILES[service.id]!) : undefined
  }

  return { source, icons, count, serviceCount, serviceTotal, names, replace, remove, urlOf, urlFor }
})
