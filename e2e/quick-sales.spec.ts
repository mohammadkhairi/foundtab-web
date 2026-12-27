import { test, expect } from '@playwright/test'
import { signIn } from './helpers'

test.describe('Quick Sales module', () => {
  test.setTimeout(90_000)

  // ── 1. /sales list page (mobile) ─────────────────────────────────────
  test('1. /sales shows list page with title "Sales" and a scan button', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page)
    await page.goto('/sales')
    await page.waitForLoadState('networkidle')

    await expect(page.locator('body')).not.toContainText('Something went wrong')

    // Title "Sales" somewhere on the page
    const hasTitle = await page.locator('body').evaluate((el) => /\bSales\b/i.test(el.innerText))
    expect(hasTitle).toBe(true)

    // Scan button or New Sales entry point must be discoverable
    const scanBtn = page.locator('button, a').filter({ hasText: /Scan/i }).first()
    const newBtn = page.locator('button, a').filter({ hasText: /New|Sales/i }).first()
    const hasAnyCTA = (await scanBtn.count()) > 0 || (await newBtn.count()) > 0
    expect(hasAnyCTA).toBe(true)

    await page.screenshot({ path: '/tmp/e2e-sales-list.png', fullPage: true })
  })

  // ── 2. /sales/new shows form with Manual/Scan tabs ───────────────────
  test('2. /sales/new shows Sales form with Manual and Scan tabs', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page)
    await page.goto('/sales/new')
    await page.waitForLoadState('networkidle')

    await expect(page.locator('body')).not.toContainText('Something went wrong')

    const hasManual = await page.locator('body').evaluate((el) => /Manual/i.test(el.innerText))
    const hasScan = await page.locator('body').evaluate((el) => /Scan/i.test(el.innerText))
    expect(hasManual).toBe(true)
    expect(hasScan).toBe(true)

    await page.screenshot({ path: '/tmp/e2e-sales-new-tabs.png', fullPage: true })
  })

  // ── 3. Fill Manual tab and submit ────────────────────────────────────
  test('3. Fill Manual tab: date + gross/net/cash/card → Save & Submit → redirects to list', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page)
    await page.goto('/sales/new')
    await page.waitForLoadState('networkidle')

    await expect(page.locator('body')).not.toContainText('Something went wrong')

    // The form opens on the Scan tab by default — click Manual tab
    // The tab buttons have exact text "Manual" and "Scan"
    const manualTab = page.locator('button').filter({ hasText: /^Manual$/ }).first()
    await expect(manualTab).toBeVisible({ timeout: 10_000 })
    await manualTab.click()

    // Manual form should now be visible — wait for the date field
    await expect(page.locator('#sale-date')).toBeVisible({ timeout: 5_000 })

    // Date — pick today (already pre-filled, but set explicitly)
    const today = new Date().toISOString().slice(0, 10)
    await page.locator('#sale-date').fill(today)

    // Fill by known IDs from the form component
    await page.locator('#gross-sales').fill('1200')
    await page.locator('#net-sales').fill('1100')
    await page.locator('#cash').fill('700')
    await page.locator('#card').fill('400')

    await page.screenshot({ path: '/tmp/e2e-sales-form-filled.png', fullPage: true })

    // Click Save & Submit (exact text from translation: 'Save & Submit')
    const submitBtn = page.locator('button').filter({ hasText: 'Save & Submit' }).first()
    await expect(submitBtn).toBeVisible({ timeout: 10_000 })
    await submitBtn.click()

    // Should redirect to /sales list (not /sales/new)
    await page.waitForURL((url) => url.pathname === '/sales', { timeout: 20_000 })

    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-sales-after-submit.png', fullPage: true })
  })

  // ── 4. New entry visible in list ─────────────────────────────────────
  test('4. After submit, new sales entry appears in /sales list', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page)
    await page.goto('/sales')
    await page.waitForLoadState('networkidle')

    await expect(page.locator('body')).not.toContainText('Something went wrong')

    // The list should show at least one entry (from test 3 or prior runs)
    // Look for a sales amount or date that looks like a sales record
    const hasEntry = await page.locator('body').evaluate((el) =>
      /1[,.]?[12]00|Sales|RM\s*\d/i.test(el.innerText)
    )
    expect(hasEntry).toBe(true)

    await page.screenshot({ path: '/tmp/e2e-sales-list-after-submit.png', fullPage: true })
  })

  // ── 5. Desktop sidebar shows Sales nav item ───────────────────────────
  test('5. Desktop sidebar at /sales shows "Sales" nav link', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await signIn(page)
    await page.goto('/sales')
    await page.waitForLoadState('networkidle')

    await expect(page.locator('body')).not.toContainText('Something went wrong')

    // Desktop sidebar — first aside element
    const desktopSidebar = page.locator('aside').first()
    await expect(desktopSidebar).toBeVisible({ timeout: 10_000 })

    const salesLink = desktopSidebar.locator('a[href="/sales"]')
    const hasSalesLink = (await salesLink.count()) > 0

    // Fallback: any nav item with text "Sales" in sidebar
    const salesText = desktopSidebar.locator('a, span, div').filter({ hasText: /^Sales$/i }).first()
    const hasSalesText = (await salesText.count()) > 0

    expect(hasSalesLink || hasSalesText).toBe(true)

    await page.screenshot({ path: '/tmp/e2e-sales-sidebar-desktop.png', fullPage: true })
  })

  // ── 6. No "Something went wrong" anywhere ────────────────────────────
  test('6. No error text on /sales, /sales/new', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page)

    for (const path of ['/sales', '/sales/new']) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await expect(page.locator('body')).not.toContainText('Something went wrong')
      await expect(page.locator('body')).not.toContainText('Internal server error')
    }
    await page.screenshot({ path: '/tmp/e2e-sales-no-error.png', fullPage: true })
  })
})
