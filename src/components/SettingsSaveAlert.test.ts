import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { SETTINGS_KEY } from '../domain/settings-schema.ts'
import { useSettingsStore } from '../stores/settings.ts'
import { mount, settle } from '../test-utils/mount.ts'

const { downloadText } = vi.hoisted(() => ({ downloadText: vi.fn() }))
vi.mock('../domain/backup.ts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../domain/backup.ts')>()), downloadText }))
const { default: SettingsSaveAlert } = await import('./SettingsSaveAlert.vue')

const S = 'https://acme.awsapps.com/start'
const button = (root: ParentNode, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text)!

describe('SettingsSaveAlert', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    downloadText.mockReset()
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('stays out of sight while settings are saved', async () => {
    const { el, unmount } = mount(SettingsSaveAlert)
    useSettingsStore().updateAccount(S, '111111111111', { alias: 'X' })
    await settle()
    expect(el.textContent).toBe('')
    unmount()
  })

  it('warns that changes are not saved, offers the settings to download, and saves again on request', async () => {
    const { el, unmount } = mount(SettingsSaveAlert)
    const settings = useSettingsStore()
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    settings.updateAccount(S, '111111111111', { alias: 'X' })
    await nextTick()
    await settle()
    expect(el.textContent).toContain('Your changes are not being saved')
    expect(el.textContent).toContain('Settings → Service icons')
    button(el, 'Download settings').click()
    expect(downloadText).toHaveBeenCalledWith(expect.stringMatching(/^aws-sessions-settings-.*\.json$/), settings.exportJson())
    vi.mocked(localStorage.setItem).mockRestore()
    button(el, 'Try again').click()
    await settle()
    expect(el.textContent).toBe('')
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).sessions[S].accounts['111111111111']).toEqual({ alias: 'X' })
    unmount()
  })
})
