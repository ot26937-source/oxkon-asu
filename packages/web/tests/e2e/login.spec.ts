import { expect, test } from '@playwright/test'

test('admin can sign in with credentials', async ({ page }) => {
  await page.goto('/en/login')

  await page.getByLabel('Email').fill('admin@vuexy.com')
  await page.getByLabel('Password').fill('admin')
  await page.getByRole('button', { name: 'Login' }).click()

  await expect(page).toHaveURL(/\/en\/dashboards\/crm/, { timeout: 30_000 })
})
