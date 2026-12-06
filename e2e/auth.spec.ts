import { test, expect } from '@playwright/test'

test.describe('Unauthenticated pages', () => {
  test('sign-in page loads with FoundTab heading', async ({ page }) => {
    await page.goto('/sign-in')
    await page.waitForLoadState('domcontentloaded')
    const title = await page.title()
    expect(title).toContain('FoundTab')
    // Sign-in page uses an img logo, not an h1 heading
    await expect(page.locator('img[alt="FoundTab"]')).toBeVisible({ timeout: 10_000 })
  })

  test('sign-up page loads with FoundTab heading', async ({ page }) => {
    // /sign-up redirects to /sign-in — both should show the FoundTab logo
    await page.goto('/sign-up')
    await page.waitForURL('**/sign-in**', { timeout: 10_000 })
    const title = await page.title()
    expect(title).toContain('FoundTab')
    await expect(page.locator('img[alt="FoundTab"]')).toBeVisible({ timeout: 10_000 })
  })

  test('root path redirects unauthenticated user to /sign-in', async ({ page }) => {
    await page.goto('/')
    await page.waitForURL('**/sign-in**', { timeout: 15_000 })
    expect(page.url()).toContain('/sign-in')
  })

  test('/dashboard redirects unauthenticated user to /sign-in', async ({ page }) => {
    await page.goto('/dashboard')
    await page.waitForURL('**/sign-in**', { timeout: 15_000 })
    expect(page.url()).toContain('/sign-in')
  })
})
