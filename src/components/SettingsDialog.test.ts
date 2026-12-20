import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SERVICES } from '../../shared/services.ts'
import { ApiError } from '../api/client.ts'
import { useNotify } from '../composables/useNotify.ts'
import { SERVICE_ICONS_KEY, useServiceIconsStore } from '../stores/service-icons.ts'
import { useSettingsStore } from '../stores/settings.ts'
import { ICON_SVG, iconFile } from '../test-utils/icons.ts'
import { mount, settle } from '../test-utils/mount.ts'
import SettingsDialog from './SettingsDialog.vue'

const mockApi = vi.hoisted(() => ({ awsIcons: vi.fn() }))
vi.mock('../api/client.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client.ts')>()),
  api: mockApi,
}))
const S3 = 'Arch_Amazon-Simple-Storage-Service_16.svg'

describe('SettingsDialog', () => {
  // happy-dom has no visualViewport, which Vuetify's overlays read to position themselves.
  beforeEach(() => {
    vi.stubGlobal('visualViewport', {
      width: 1440, height: 900, scale: 1, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0,
      addEventListener() {}, removeEventListener() {},
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    mockApi.awsIcons.mockReset()
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('explains signing out first in a tooltip next to the toggle', async () => {
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    expect(document.body.textContent).toContain('Sign out of the current console session before opening another account')
    const info = document.querySelector<HTMLElement>('[aria-label="About signing out first"]')
    expect(info).not.toBeNull()
    info!.dispatchEvent(new Event('mouseenter'))
    info!.focus()
    await new Promise((r) => setTimeout(r, 50))
    await settle()
    const tip = document.querySelector('.v-tooltip')?.textContent ?? ''
    expect(tip).toContain('You must first log out')
    expect(tip).toContain('signs out console tabs that are already open')
    unmount()
  })

  it('switches the visual mode between the browser default, light and dark', async () => {
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    const segments = [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Visual mode"] button')]
    expect(segments.map((b) => b.textContent?.trim())).toEqual(['Browser default', 'Light', 'Dark'])
    expect(segments[0]!.getAttribute('aria-pressed')).toBe('true')
    segments[2]!.click()
    await settle()
    expect(segments[2]!.getAttribute('aria-pressed')).toBe('true')
    footerButton('Save').click()
    await settle()
    expect(useSettingsStore().settings.global.visualMode).toBe('dark')
    unmount()
  })

  const footerButton = (text: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('.aws-modal__footer button')].find((b) => b.textContent?.trim() === text)!
  const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text)!
  const sectionText = (title: string) =>
    [...document.querySelectorAll('.aws-section')].find((s) => s.querySelector('h3')?.textContent?.trim() === title)?.textContent ?? ''
  async function chooseFolder(files: File[]) {
    const input = document.querySelector<HTMLInputElement>('input[type="file"][webkitdirectory]')!
    Object.defineProperty(input, 'files', { value: files })
    input.dispatchEvent(new Event('change'))
    await new Promise((r) => setTimeout(r, 20))
    await settle()
  }

  it('offers Close and Save, Save last as the main action', async () => {
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    expect([...document.querySelectorAll('.aws-modal__footer button')].map((b) => b.textContent?.trim())).toEqual(['Close', 'Save'])
    unmount()
  })

  it('keeps the changes in the dialog until Save, which applies them and closes it', async () => {
    const onUpdate = vi.fn()
    const { unmount } = mount(SettingsDialog, { modelValue: true, 'onUpdate:modelValue': onUpdate })
    await settle()
    const settings = useSettingsStore()
    document.querySelectorAll<HTMLButtonElement>('[aria-label="Visual mode"] button')[2]!.click()
    document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click() // sign out first
    await settle()
    expect(settings.settings.global).toMatchObject({ logoutFirst: false })
    expect(settings.settings.global.visualMode).toBeUndefined()
    footerButton('Save').click()
    await settle()
    expect(settings.settings.global).toMatchObject({ visualMode: 'dark', logoutFirst: true })
    expect(onUpdate).toHaveBeenCalledWith(false)
    unmount()
  })

  it('drops the changes on Close', async () => {
    const onUpdate = vi.fn()
    const first = mount(SettingsDialog, { modelValue: true, 'onUpdate:modelValue': onUpdate })
    await settle()
    document.querySelectorAll<HTMLButtonElement>('[aria-label="Visual mode"] button')[2]!.click()
    await settle()
    footerButton('Close').click()
    await settle()
    expect(onUpdate).toHaveBeenCalledWith(false)
    expect(useSettingsStore().settings.global.visualMode).toBeUndefined()
    first.unmount()
  })

  it('shows the imported values after an import, so that Save keeps them', async () => {
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    const settings = useSettingsStore()
    const backup = JSON.parse(settings.exportJson())
    backup.global = { ...backup.global, visualMode: 'dark', logoutFirst: true }
    const input = document.querySelector<HTMLInputElement>('input[type="file"][accept*="json"]')!
    Object.defineProperty(input, 'files', { value: [new File([JSON.stringify(backup)], 'backup.json')] })
    input.dispatchEvent(new Event('change'))
    await new Promise((r) => setTimeout(r, 20))
    await settle()
    footerButton('Replace').click()
    await settle()
    expect(settings.settings.global).toMatchObject({ visualMode: 'dark', logoutFirst: true })
    footerButton('Save').click()
    await settle()
    expect(settings.settings.global).toMatchObject({ visualMode: 'dark', logoutFirst: true })
    unmount()
  })

  it('says which parts act right away', async () => {
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    const sections = [...document.querySelectorAll('.aws-section')].map((s) => s.textContent ?? '')
    expect(sections.find((t) => t.includes('Backup'))).toContain('right away')
    unmount()
  })

  it('loads service icons from a chosen folder, right away, then removes them', async () => {
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    await chooseFolder([iconFile('Icon-package_test/Arch_Storage/16/Arch_Amazon-Simple-Storage-Service_16.svg')])
    const icons = useServiceIconsStore()
    expect(icons.count).toBe(1)
    expect(sectionText('Service icons')).toContain(`1 AWS icon (1 of ${SERVICES.length} services), from Icon-package_test`)
    expect(sectionText('Service icons')).toContain('right away')
    button('Remove').click()
    await settle()
    expect(icons.count).toBe(0)
    expect(localStorage.getItem(SERVICE_ICONS_KEY)).toBeNull()
    unmount()
  })

  it('keeps the loaded icons when the chosen folder has none of them', async () => {
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    const icons = useServiceIconsStore()
    icons.replace({ source: 'Icon-package_test', icons: { [S3]: ICON_SVG } })
    await chooseFolder([iconFile('Downloads/photo.png', 'x')])
    expect([icons.count, icons.source]).toEqual([1, 'Icon-package_test'])
    expect(useNotify().notices.value[0]).toMatchObject({ type: 'error', text: expect.stringContaining('No AWS icons in Downloads') })
    unmount()
  })

  async function download() {
    button('Download from AWS').click()
    await new Promise((r) => setTimeout(r, 20))
    await settle()
  }

  it('downloads the AWS icons with one click', async () => {
    mockApi.awsIcons.mockResolvedValue({ source: 'Icon-package_test', icons: { [S3]: ICON_SVG, 'Arch_Amazon-FSx_16.svg': ICON_SVG } })
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    await download()
    expect(mockApi.awsIcons).toHaveBeenCalledTimes(1)
    expect(useServiceIconsStore().count).toBe(2)
    expect(sectionText('Service icons')).toContain(`2 AWS icons (1 of ${SERVICES.length} services), from Icon-package_test`)
    expect(useNotify().notices.value[0]).toMatchObject({ type: 'success', text: '2 AWS icons downloaded' })
    unmount()
  })

  it('says why a download failed, and keeps the icons it had', async () => {
    mockApi.awsIcons.mockRejectedValue(new ApiError(502, 'AWS_ERROR', "AWS's icons page answered HTTP 500"))
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    const icons = useServiceIconsStore()
    icons.replace({ source: 'Icon-package_test', icons: { [S3]: ICON_SVG } })
    await download()
    expect(icons.count).toBe(1)
    expect(useNotify().notices.value[0]).toMatchObject({ type: 'error', text: "AWS's icons page answered HTTP 500" })
    unmount()
  })

  it('says so when the browser cannot keep the downloaded icons', async () => {
    mockApi.awsIcons.mockResolvedValue({ source: 'Icon-package_test', icons: { [S3]: ICON_SVG } })
    const { unmount } = mount(SettingsDialog, { modelValue: true })
    await settle()
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await download()
    expect(useServiceIconsStore().count).toBe(0)
    expect(useNotify().notices.value[0]).toMatchObject({ type: 'error', text: expect.stringContaining('browser storage is full') })
    unmount()
  })
})
