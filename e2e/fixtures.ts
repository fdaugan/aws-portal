import { test as base, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { E2E_HOME } from './settings.ts'

declare global {
  interface Window {
    /** The URLs the app sent new tabs to, in order (see the `app` fixture). */
    __opened: string[]
  }
}

export const test = base.extend<{ app: Page }>({
  /**
   * The app, unlocked, with the accounts of the selected session listed. New tabs are stand-ins that record where the
   * app sends them: tests check the console URL without loading it (and the browser resolves no host but 127.0.0.1).
   */
  app: async ({ page }, use) => {
    await page.addInitScript(() => {
      window.__opened = []
      window.open = () =>
        ({
          opener: {},
          close() {},
          location: {
            set href(url: string) {
              window.__opened.push(url)
            },
          },
        }) as unknown as Window
    })
    const secret = readFileSync(join(E2E_HOME, 'aws-sessions', 'secret'), 'utf8').trim()
    await page.goto(`/unlock#${secret}`)
    await expect(page.locator('.account-row').first()).toBeVisible()
    await use(page)
  },
})

/** The URLs the app sent new tabs to. */
export const opened = (page: Page) => page.evaluate(() => window.__opened)
export { expect }
