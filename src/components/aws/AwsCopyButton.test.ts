import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, settle } from '../../test-utils/mount.ts'
import AwsCopyButton from './AwsCopyButton.vue'

describe('AwsCopyButton', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('opens its feedback below the button when placed at the bottom', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
    const { el, unmount } = mount(AwsCopyButton, { text: 'aws sso login', placement: 'bottom' })
    el.querySelector('button')!.click()
    await settle()
    expect(el.querySelector('.aws-copy__popover--bottom')?.textContent).toContain('Copied')
    unmount()
  })
})
