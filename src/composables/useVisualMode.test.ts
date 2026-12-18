import { defineComponent } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import { useTheme } from 'vuetify'
import { useSettingsStore } from '../stores/settings.ts'
import { mount, settle } from '../test-utils/mount.ts'
import { useVisualMode } from './useVisualMode.ts'

describe('useVisualMode', () => {
  afterEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('applies the chosen visual mode to the page, the browser default when none is chosen', async () => {
    let theme!: ReturnType<typeof useTheme>
    const { unmount } = mount(
      defineComponent({
        setup() {
          useVisualMode()
          theme = useTheme()
          return () => null
        },
      }),
    )
    await settle()
    expect(theme.isSystem.value).toBe(true)
    useSettingsStore().setGlobal({ visualMode: 'dark' })
    await settle()
    expect([theme.isSystem.value, theme.global.name.value]).toEqual([false, 'dark'])
    useSettingsStore().setGlobal({ visualMode: 'light' })
    await settle()
    expect(theme.global.name.value).toBe('light')
    useSettingsStore().setGlobal({ visualMode: 'system' })
    await settle()
    expect(theme.isSystem.value).toBe(true)
    unmount()
  })
})
