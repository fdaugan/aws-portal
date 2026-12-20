import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, opened, test } from './fixtures.ts'

test('lists the accounts of the selected session, which is signed in', async ({ app: page }) => {
  await expect(page.locator('.account-row')).toHaveCount(14)
  await expect(page.locator('.aws-top-nav__status')).toHaveText('Valid')
  await expect(page.locator('.aws-container__header').filter({ hasText: 'All accounts' })).toContainText('Updated just now')
})

test('opens the console from the keyboard, picking a role when the account has several', async ({ app: page }) => {
  await page.keyboard.press('Control+k')
  await page.getByLabel('Search accounts').fill('api-dev')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option')).toHaveText(['AdministratorAccess', 'ReadOnlyAccess'])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(() => opened(page)).toEqual([expect.stringMatching(/^https:\/\/([a-z0-9-]+\.)?console\.aws\.amazon\.com\//)])
  await expect(page.locator('.recent-row')).toContainText('ReadOnlyAccess')
})

test('lists every session, signing in to the one that needs it', async ({ app: page }) => {
  await page.locator('.aws-top-nav__utility').click()
  await page.getByRole('listitem').or(page.locator('.v-list-item')).filter({ hasText: 'All sessions' }).first().click()
  await expect(page.locator('.aws-top-nav__utility')).toContainText('Session: All sessions')
  const notice = page.locator('.v-alert').filter({ hasText: 'legacy-corp' })
  await expect(notice).toContainText('Sign in to legacy-corp to list its accounts.')
  await notice.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator('.account-row__session').filter({ hasText: 'legacy-corp' })).toHaveCount(3, { timeout: 15_000 })
  await expect(notice).toHaveCount(0)
})

test('tags an account, then filters on the tag', async ({ app: page }) => {
  const row = page.locator('.account-row').filter({ hasText: 'shop-prod' })
  await row.getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Tags').fill('retail')
  await page.getByLabel('Tags').press('Enter')
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Save' }).click()
  await expect(row.locator('.account-row__tag')).toHaveText(['retail'])
  await page.locator('.aws-side-nav__tag').filter({ hasText: 'retail' }).click()
  await expect(page.locator('.account-row')).toHaveCount(1)
  await page.getByLabel('Remove the tag filter').click()
  await expect(page.locator('.account-row')).toHaveCount(14)
})

test('saves a console URL as a link, then opens it', async ({ app: page }) => {
  const row = page.locator('.account-row').filter({ hasText: 'shop-dev' })
  await row.getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('button', { name: 'Add link' }).click()
  await page.getByLabel('Link label').fill('Logs')
  await page.getByLabel('Link page').fill('https://eu-west-3.console.aws.amazon.com/cloudwatch/home?region=eu-west-3#logsV2:log-groups')
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Save' }).click()
  await row.locator('.account-row__link').filter({ hasText: 'Logs' }).click()
  await expect.poll(() => opened(page)).toEqual(['https://eu-west-3.console.aws.amazon.com/cloudwatch/home?region=eu-west-3#logsV2:log-groups'])
})

test('shows a CLI profile, or the one already in the config', async ({ app: page }) => {
  const row = page.locator('.account-row').filter({ hasText: 'acme-identity' })
  await row.getByRole('button', { name: 'Roles of acme-identity' }).click()
  await row.locator('.account-row__role').filter({ hasText: 'AdministratorAccess' }).getByRole('button', { name: 'CLI profile' }).click()
  await expect(page.locator('.aws-modal .aws-code')).toHaveText(
    /\[profile acme-identity\.administratoraccess\]\nsso_session = acme\nsso_account_id = 222222222222\nsso_role_name = AdministratorAccess/,
  )
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Close' }).click()
  await row.locator('.account-row__role').filter({ hasText: 'ReadOnlyAccess' }).getByRole('button', { name: 'CLI profile' }).click()
  await expect(page.locator('.aws-modal')).toContainText('Already in your config as acme-identity')
})

test('applies settings on Save only', async ({ app: page }) => {
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Dark' }).click()
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('.v-theme--dark.v-application')).toHaveCount(0)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Dark' }).click()
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.v-theme--dark.v-application')).toHaveCount(1)
})

test('downloads the AWS icons, then shows them on links', async ({ app: page }) => {
  // The fake server answers made-up icons and makes no network call.
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Download from AWS' }).click()
  await expect(page.getByText(/\d+ AWS icons \(\d+ of \d+ services\), from Icon-package_fake/)).toBeVisible()
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Close' }).click()

  const row = page.locator('.account-row').filter({ hasText: 'shop-dev' })
  await row.getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('button', { name: 'Add link' }).click()
  await page.getByLabel('Link label').fill('Logs')
  await page.getByLabel('Link page').fill('https://eu-west-3.console.aws.amazon.com/cloudwatch/home?region=eu-west-3#logsV2:log-groups')
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Save' }).click()
  await expect(row.locator('.account-row__link').filter({ hasText: 'Logs' }).locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml/)
})

test('gives an account an AWS icon', async ({ app: page }) => {
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Download from AWS' }).click()
  await expect(page.getByText(/AWS icons \(\d+ of \d+ services\), from Icon-package_fake/)).toBeVisible()
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Close' }).click()

  const row = page.locator('.account-row').filter({ hasText: 'shop-dev' })
  await row.getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('button', { name: 'Choose icon' }).click()
  await page.getByLabel('Search icons').fill('simple storage')
  await page.getByRole('button', { name: 'Amazon Simple Storage Service' }).click()
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Save' }).click()
  await expect(row.locator('.aws-avatar img')).toHaveAttribute('src', /^data:image\/svg\+xml/)
})

test('loads service icons from a folder, then shows them on links', async ({ app: page }, testInfo) => {
  // A made-up icon in a folder shaped like AWS's icon package: none of AWS's files are in this repository.
  const folder = testInfo.outputPath('Icon-package_e2e')
  mkdirSync(join(folder, 'Arch_Management-Tools', '16'), { recursive: true })
  writeFileSync(
    join(folder, 'Arch_Management-Tools', '16', 'Arch_Amazon-CloudWatch_16.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#e7157b"/></svg>',
  )
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.locator('input[webkitdirectory]').setInputFiles(folder)
  await expect(page.getByText(/1 AWS icon \(1 of \d+ services\), from Icon-package_e2e/)).toBeVisible()
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Close' }).click()

  const row = page.locator('.account-row').filter({ hasText: 'shop-dev' })
  await row.getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('button', { name: 'Add link' }).click()
  await page.getByLabel('Link label').fill('Logs')
  await page.getByLabel('Link page').fill('https://eu-west-3.console.aws.amazon.com/cloudwatch/home?region=eu-west-3#logsV2:log-groups')
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Save' }).click()
  await expect(row.locator('.account-row__link').filter({ hasText: 'Logs' }).locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml/)
})
