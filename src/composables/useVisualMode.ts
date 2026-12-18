import { watch } from 'vue'
import { useTheme } from 'vuetify'
import { useSettingsStore } from '../stores/settings.ts'

/** Applies the visual mode chosen in the settings to the page; without a choice it follows the browser. */
export function useVisualMode(): void {
  const settings = useSettingsStore()
  const theme = useTheme()
  watch(
    () => settings.settings.global.visualMode ?? 'system',
    (mode) => theme.change(mode),
    { immediate: true },
  )
}
