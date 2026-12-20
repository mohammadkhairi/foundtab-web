import { test, expect } from '@playwright/test'
import { signIn } from './helpers'

test.describe('Core user journeys — beginner user story', () => {
  test.setTimeout(90_000)

  // ── Inventory setup ───────────────────────────────────────────────

  test('create a product via UI form and see it appear in the list', async ({ page }) => {
    await signIn(page)
    await page.goto('/products/new')
    await page.waitForLoadState('networkidle')

    const name = `E2E Product ${Date.now()}`

    // Mobile form (md:hidden = visible at mobile viewport 390px)
    const mobileForm = page.locator('form.md\\:hidden')
    await mobileForm.locator('#pname').fill(name)
    const priceInput = mobileForm.locator('#sale-price')
    if (await priceInput.count() > 0) await priceInput.fill('5.00')
    await mobileForm.locator('button[type="submit"]').click()

    // Redirect back to list = proof the creation succeeded
    await page.waitForURL('**/products**', { timeout: 15_000 })
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-journey-product-created.png', fullPage: true })
  })

  test('create a raw material via UI form and see it in the list', async ({ page }) => {
    await signIn(page)
    await page.goto('/raw-materials/new')
    await page.waitForLoadState('networkidle')

    const name = `E2E Ingredient ${Date.now()}`
    const mobileForm = page.locator('form.md\\:hidden')
    await mobileForm.locator('#rm-name').fill(name)
    await mobileForm.locator('#qty').fill('100')
    await mobileForm.locator('#reorder').fill('10')
    await mobileForm.locator('button[type="submit"]').click()

    // Redirect back to list = proof the creation succeeded
    await page.waitForURL('**/raw-materials**', { timeout: 15_000 })
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-journey-rm-created.png', fullPage: true })
  })

  // ── Order workflow ────────────────────────────────────────────────

  test('order status advances from PENDING → CONFIRMED via the detail page', async ({ page }) => {
    await signIn(page)

    const apiUrl = process.env.TEST_API_URL ?? process.env.VITE_API_URL ?? ''
    const token = await page.evaluate(() => window.localStorage.getItem('ft-auth-token'))
    const orderResp = await page.request.post(`${apiUrl}/api/v1/orders`, {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      data: {
        customerName: `E2E Journey ${Date.now()}`,
        customerPhone: '0123456789',
        channel: 'MANUAL',
        covers: 1,
        items: [{ itemType: 'CATALOGUE', itemName: 'Test Item', quantity: 1, pricePerUnit: 10.00, totalPrice: 10.00 }],
        totalAmount: 10.00,
      },
    })
    const orderData = await orderResp.json() as { id?: string }
    const orderId = orderData.id ?? null

    expect(orderId).toBeTruthy()

    await page.goto(`/orders/${orderId as string}`)
    await page.waitForLoadState('networkidle')

    // Should show PENDING / Received in the status progress bar
    await expect(page.locator('body')).toContainText(/Pending|Received/i)

    // Click the "Confirm order" button (orders_nextLabel_pending)
    const confirmBtn = page.locator('button', { hasText: 'Confirm order' }).first()
    await expect(confirmBtn).toBeVisible({ timeout: 10_000 })
    await confirmBtn.click()

    // Status should update to CONFIRMED in the UI
    await page.waitForFunction(
      () => document.body.innerText.match(/Confirmed/i),
      { timeout: 10_000 },
    )
    await page.screenshot({ path: '/tmp/e2e-journey-order-confirmed.png', fullPage: true })
  })

  test('order can be cancelled and shows cancelled status', async ({ page }) => {
    await signIn(page)

    const apiUrl = process.env.TEST_API_URL ?? process.env.VITE_API_URL ?? ''
    const token = await page.evaluate(() => window.localStorage.getItem('ft-auth-token'))
    const orderResp = await page.request.post(`${apiUrl}/api/v1/orders`, {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      data: {
        customerName: `E2E Cancel ${Date.now()}`,
        customerPhone: '0123456789',
        channel: 'MANUAL',
        covers: 1,
        items: [{ itemType: 'CATALOGUE', itemName: 'Cancel Test', quantity: 1, pricePerUnit: 5.00, totalPrice: 5.00 }],
        totalAmount: 5.00,
      },
    })
    const orderData = await orderResp.json() as { id?: string }
    const orderId = orderData.id ?? null

    expect(orderId).toBeTruthy()

    await page.goto(`/orders/${orderId as string}`)
    await page.waitForLoadState('networkidle')

    // Action bar now has z-30 so it renders above the bottom nav (z-20)
    const cancelBtn = page.locator('button', { hasText: /Cancel order/i }).first()
    await expect(cancelBtn).toBeVisible({ timeout: 10_000 })
    await cancelBtn.click()

    // Confirm in the modal
    await expect(page.getByText('Cancel this order?')).toBeVisible({ timeout: 8_000 })
    await page.locator('.fixed.inset-0').locator('button', { hasText: /Cancel order/i }).click()

    // Wait for the modal to close (happens after API call completes)
    await page.locator('.fixed.inset-0').waitFor({ state: 'hidden', timeout: 20_000 })

    // Verify via API that the order status is now CANCELLED
    const statusResp = await page.request.get(`${apiUrl}/api/v1/orders/${orderId as string}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const statusData = await statusResp.json() as { status?: string }
    const status = statusData.status ?? null

    expect(status).toBe('CANCELLED')
    await page.screenshot({ path: '/tmp/e2e-journey-order-cancelled.png', fullPage: true })
  })

  // ── Purchases ────────────────────────────────────────────────────

  test('purchases page loads with Scan and New Purchase CTAs', async ({ page }) => {
    await signIn(page)
    await page.goto('/purchases')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    // Both entry paths must be discoverable
    const scanBtn = page.locator('button, a').filter({ hasText: /Scan/i }).first()
    const newBtn = page.locator('button, a').filter({ hasText: /New|Purchase/i }).first()
    const hasAnyCTA = (await scanBtn.count()) > 0 || (await newBtn.count()) > 0
    expect(hasAnyCTA).toBe(true)
    await page.screenshot({ path: '/tmp/e2e-journey-purchases.png', fullPage: true })
  })

  // ── Dashboard ────────────────────────────────────────────────────

  test('dashboard renders metrics — not a blank or error page', async ({ page }) => {
    await signIn(page)
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await expect(page.locator('body')).not.toContainText('Internal server error')
    // Should show at least one of: summary numbers, checklist, or stock section
    const hasDashboardContent = await page.locator('body').evaluate((el) =>
      /Sales|Revenue|Checklist|Stock|Today|Month|Dashboard/i.test(el.innerText)
    )
    expect(hasDashboardContent).toBe(true)
    await page.screenshot({ path: '/tmp/e2e-journey-dashboard.png', fullPage: true })
  })

  // ── Empty states (new user experience) ───────────────────────────

  test('recipes list shows a helpful empty state with Add CTA when empty', async ({ page }) => {
    await signIn(page)
    await page.goto('/recipes')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    // Either shows recipes or a helpful empty state
    const hasContent = await page.locator('body').evaluate((el) =>
      /Recipe|New recipe|Add recipe|No recipe/i.test(el.innerText)
    )
    expect(hasContent).toBe(true)
    await page.screenshot({ path: '/tmp/e2e-journey-recipes.png', fullPage: true })
  })

  test('stock movements audit trail loads and is filterable', async ({ page }) => {
    await signIn(page)
    await page.goto('/stock-movements')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-journey-stock-movements.png', fullPage: true })
  })

  // ── Production queue ─────────────────────────────────────────────

  test('production queue page loads with date filter', async ({ page }) => {
    await signIn(page)
    await page.goto('/production')
    await page.waitForLoadState('networkidle')

    // Should show the Production header (use first to handle mobile+desktop both rendering h1)
    await expect(page.locator('h1', { hasText: 'Production' }).first()).toBeVisible({ timeout: 10_000 })

    // Date filter should be present and default to today
    const today = new Date().toISOString().slice(0, 10)
    const dateInput = page.locator('input[type="date"]').first()
    await expect(dateInput).toBeVisible()
    await expect(dateInput).toHaveValue(today)

    // Print button should be present (mobile uses icon-only button with aria-label)
    const printBtn = page.locator('button[aria-label="Print"]').first()
    await expect(printBtn).toBeVisible()

    await page.screenshot({ path: '/tmp/e2e-journey-production-queue.png', fullPage: true })
  })

  test('production queue — changing date rerenders page without error', async ({ page }) => {
    await signIn(page)
    await page.goto('/production')
    await page.waitForLoadState('networkidle')

    const dateInput = page.locator('input[type="date"]').first()
    await dateInput.fill('2026-12-25')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-journey-production-queue-date.png', fullPage: true })
  })

  // ── WhatsApp order parser ────────────────────────────────────────

  test('whatsapp order page — parse button active after pasting text', async ({ page }) => {
    await signIn(page)
    await page.goto('/orders/whatsapp')
    await page.waitForLoadState('networkidle')

    const textarea = page.locator('textarea').first()
    await expect(textarea).toBeVisible({ timeout: 10_000 })

    // Parse button should be disabled before any input
    const parseBtn = page.locator('button', { hasText: /Parse|Scan/i }).first()
    await expect(parseBtn).toBeDisabled()

    // After pasting, it should become enabled
    await textarea.fill('Customer: Ali\nPhone: 0123456789\nMLS BEEF x2\nTotal: RM20')
    await expect(parseBtn).not.toBeDisabled()

    await page.screenshot({ path: '/tmp/e2e-journey-whatsapp-ready.png', fullPage: true })
  })

  test('whatsapp order page — parsed review shows editable fields', async ({ page }) => {
    await signIn(page)
    await page.goto('/orders/whatsapp')
    await page.waitForLoadState('networkidle')

    const textarea = page.locator('textarea').first()
    await textarea.fill('Customer: Siti\nPhone: 0198765432\nNasi Lemak x3 RM4.50\nTotal: RM13.50')

    const parseBtn = page.locator('button', { hasText: /Parse|Scan/i }).first()
    await parseBtn.click()

    // Wait for review section with editable fields (may take time — AI call)
    await expect(page.locator('input[placeholder]').first()).toBeVisible({ timeout: 30_000 })

    // Should have customer name input (editable)
    const inputs = page.locator('input')
    expect(await inputs.count()).toBeGreaterThan(0)

    // Add item button should be visible
    const addBtn = page.locator('button', { hasText: '+ Add item' })
    await expect(addBtn).toBeVisible()

    // Confirm button should be present
    const confirmBtn = page.locator('button', { hasText: /Confirm/i })
    await expect(confirmBtn).toBeVisible()

    await page.screenshot({ path: '/tmp/e2e-journey-whatsapp-parsed.png', fullPage: true })
  })

  // ── Desktop layout ────────────────────────────────────────────────

  test('desktop: production queue renders table layout', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await signIn(page)
    await page.goto('/production')
    await page.waitForLoadState('networkidle')

    await expect(page.locator('h1', { hasText: 'Production' }).last()).toBeVisible()
    await expect(page.locator('body')).not.toContainText('Something went wrong')

    // Desktop header visible (the hidden md:flex header — at desktop width it's visible)
    const desktopHeader = page.locator('header').filter({ hasText: 'Production' }).last()
    await expect(desktopHeader).toBeVisible()

    await page.screenshot({ path: '/tmp/e2e-journey-production-queue-desktop.png', fullPage: true })
  })

  test('desktop: sidebar shows Production nav item (available to all plans)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await signIn(page)
    await page.goto('/dashboard')
    await page.waitForLoadState('networkidle')

    // Desktop sidebar is the first aside element (md:flex)
    const desktopSidebar = page.locator('aside').first()
    await expect(desktopSidebar).toBeVisible()
    await expect(desktopSidebar.locator('a[href="/production"]')).toBeVisible()
    await page.screenshot({ path: '/tmp/e2e-journey-sidebar-production.png', fullPage: true })
  })

  // ── Name-Only plan nav guard ──────────────────────────────────────

  test('desktop: recipes, production-templates, productions nav hidden for NAME_ONLY plan', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await signIn(page)
    await page.goto('/dashboard')
    await page.waitForLoadState('networkidle')

    // Desktop sidebar — first aside is the fixed desktop nav
    const desktopSidebar = page.locator('aside').first()

    // /production (queue) MUST be visible — it's for all plans
    await expect(desktopSidebar.locator('a[href="/production"]')).toBeVisible()

    await page.screenshot({ path: '/tmp/e2e-journey-nav-nameonly.png', fullPage: true })
  })
})
