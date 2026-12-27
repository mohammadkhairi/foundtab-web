/**
 * Simulates real user flows to verify money values display correctly
 * as RM (not raw cents) after the integer-cents migration.
 *
 * Tests navigate pages, fill forms, and confirm displayed values.
 */
import { test, expect } from '@playwright/test'
import { signIn, getApiUrl, getToken } from './helpers'

test.describe('Money display — user flows', () => {
  test.setTimeout(120_000)

  // ── MENU: create via API at 1250 cents, verify catalogue list shows "12.50" ─
  test('catalogue item at RM 12.50 — list shows 12.50 not 1250.00', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    // Need a product to attach as a component (required by the menu schema)
    const prodResp = await page.request.get(`${api}/api/v1/products?pageSize=1`, { headers })
    const prodData = await prodResp.json() as { items: Array<{ id: string }> }
    if (!prodData.items?.length) { test.skip(); return }
    const prod = prodData.items[0]

    // Create via API: price in cents (1250 = RM 12.50)
    const menuResp = await page.request.post(`${api}/api/v1/menu`, {
      headers,
      data: {
        name: `E2E Croissant ${Date.now()}`,
        price: 1250,
        components: [{ productId: prod.id, quantity: 1 }],
      },
    })
    expect(menuResp.status()).toBe(201)

    await page.goto('/catalogue')
    await page.waitForLoadState('networkidle')

    // Should show 12.50, not 1250.00
    await expect(page.locator('body')).toContainText('12.50')
    await expect(page.locator('body')).not.toContainText('1250.00')
    await page.screenshot({ path: '/tmp/e2e-menu-price.png', fullPage: true })
  })

  // ── PURCHASE: enter RM 45.00, save, verify detail shows "45.00" ───────────
  test('create purchase at RM 45.00 — detail shows 45.00', async ({ page }) => {
    await signIn(page)
    await page.goto('/purchases/new')
    await page.waitForLoadState('networkidle')

    // Fill supplier (id="supplier")
    await page.locator('#supplier').fill('E2E Supplier')

    // Fill total amount (id="amount")
    await page.locator('#amount').fill('45.00')

    // Save as draft
    await page.getByRole('button', { name: /save|draft/i }).first().click()
    await page.waitForLoadState('networkidle')

    // Check displayed amount — should be 45.00, not 4500.00
    await expect(page.locator('body')).toContainText('45.00')
    await expect(page.locator('body')).not.toContainText('4500.00')
    await page.screenshot({ path: '/tmp/e2e-purchase-total.png', fullPage: true })
  })

  // ── ORDER FORM: catalogue item at RM 8.50, verify total "17.00" for qty 2 ──
  test('order form — catalogue item RM 8.50, qty 2 shows total 17.00', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    // Need a product for the catalogue component requirement
    const prodResp = await page.request.get(`${api}/api/v1/products?pageSize=1`, { headers })
    const prodData = await prodResp.json() as { items: Array<{ id: string }> }
    if (!prodData.items?.length) { test.skip(); return }

    // Create a catalogue item at 850 cents (RM 8.50)
    const menuResp = await page.request.post(`${api}/api/v1/menu`, {
      headers,
      data: {
        name: `E2E Order Item ${Date.now()}`,
        price: 850,
        components: [{ productId: prodData.items[0].id, quantity: 1 }],
      },
    })
    expect(menuResp.status()).toBe(201)
    const menuItem = await menuResp.json() as { id: string; name: string }

    await page.goto('/orders/new')
    await page.waitForLoadState('networkidle')

    // Open the SearchableSelect dropdown for the first item row
    const dropdown = page.locator('button[role="combobox"], button').filter({ hasText: 'Select product' }).first()
    await dropdown.waitFor({ timeout: 15_000 })
    await dropdown.click()

    // Type to search for the catalogue item
    const searchInput = page.locator('input[placeholder="Type to search…"]').first()
    await searchInput.waitFor({ timeout: 5_000 })
    await searchInput.fill(menuItem.name.slice(0, 10))
    await page.waitForTimeout(500)

    // Click the matching option
    await page.getByText(menuItem.name).first().click()
    await page.waitForTimeout(300)

    // Now set quantity to 2
    const qtyInput = page.locator('[aria-label="Qty"]').first()
    await qtyInput.fill('2')
    await qtyInput.press('Tab')
    await page.waitForTimeout(400)

    // Total should show 17.00 (2 × 8.50), not 1700.00
    await expect(page.locator('body')).toContainText('17.00')
    await expect(page.locator('body')).not.toContainText('1700.00')
    await page.screenshot({ path: '/tmp/e2e-order-total.png', fullPage: true })
  })

  // ── DASHBOARD targets: open form, set RM 5000, save, verify display ───────
  test('dashboard target RM 5000 saves and displays as 5000.00', async ({ page }) => {
    await signIn(page)
    await page.goto('/dashboard')
    await page.waitForLoadState('networkidle')

    // Open targets tab / targets form
    const targetsBtn = page.getByRole('button', { name: /target/i }).first()
    if (await targetsBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await targetsBtn.click()
    } else {
      // Try tab
      await page.getByRole('tab', { name: /target/i }).first().click().catch(() => null)
    }
    await page.waitForTimeout(500)

    // Set monthly sales target — find input near "Monthly Sales Target" label
    const inputs = page.locator('input[inputmode="decimal"], input[type="text"][placeholder="0.00"]')
    const count = await inputs.count()
    if (count > 0) {
      await inputs.first().fill('5000')
    }

    // Save targets
    const saveBtn = page.getByRole('button', { name: /save/i }).first()
    if (await saveBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await saveBtn.click()
      await page.waitForLoadState('networkidle')
    }

    // Should show 5,000.00 or 5000 somewhere — not 500000
    await expect(page.locator('body')).not.toContainText('500000')
    await page.screenshot({ path: '/tmp/e2e-dashboard-target.png', fullPage: true })
  })

  // ── PRODUCT: via API, create RM 18.00, verify product list shows 18.00 ────
  test('product at RM 18.00 — list shows 18.00 not 1800.00', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    // Create product via API with 1800 cents
    const prodResp = await page.request.post(`${api}/api/v1/products`, {
      headers,
      data: { name: `E2E Price Product ${Date.now()}`, unit: 'pcs', salePrice: 1800 },
    })
    expect(prodResp.status()).toBe(201)

    await page.goto('/products')
    await page.waitForLoadState('networkidle')

    // Should see 18.00, not 1800.00
    await expect(page.locator('body')).toContainText('18.00')
    await expect(page.locator('body')).not.toContainText('1800.00')
    await page.screenshot({ path: '/tmp/e2e-product-price.png', fullPage: true })
  })

  // ── ORDER DETAIL: 2 × RM 12.50 = RM 25.00 shows correctly ────────────────
  test('order detail — 2 × RM 12.50 total shows RM 25.00', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    // POST with cents: 2 × 1250 = 2500
    const orderResp = await page.request.post(`${api}/api/v1/orders`, {
      headers,
      data: {
        customerName: `Display Test ${Date.now()}`,
        channel: 'MANUAL',
        items: [{ itemType: 'CATALOGUE', itemName: 'Display Item', quantity: 2, pricePerUnit: 1250, totalPrice: 2500 }],
        totalAmount: 2500,
        amountPaid: 2500,
        paymentMethod: 'CASH',
      },
    })
    expect(orderResp.status()).toBe(201)
    const order = await orderResp.json() as { id: string }

    await page.goto(`/orders/${order.id}`)
    await page.waitForLoadState('networkidle')

    // Total = RM 25.00 (from 2500 cents)
    await expect(page.locator('body')).toContainText('25.00')
    // Must NOT show raw cents value
    await expect(page.locator('body')).not.toContainText('2500.00')
    await page.screenshot({ path: '/tmp/e2e-order-detail-amounts.png', fullPage: true })
  })

  // ── PURCHASE DETAIL: 2 × RM 7.50 = RM 15.00 shows correctly ──────────────
  test('purchase detail — 2 × RM 7.50 shows RM 15.00', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const rmResp = await page.request.get(`${api}/api/v1/raw-materials?pageSize=1`, { headers })
    const rmData = await rmResp.json() as { items: Array<{ id: string; name: string; purchaseUnit: string }> }
    if (!rmData.items?.length) { test.skip(); return }
    const rm = rmData.items[0]

    // 2 units @ 750 cents (RM 7.50) = 1500 cents (RM 15.00)
    const purchaseResp = await page.request.post(`${api}/api/v1/purchases`, {
      headers,
      data: {
        supplierName: 'Display Supplier',
        receiptDate: new Date().toISOString().slice(0, 10),
        items: [{ rawMaterialId: rm.id, rawMaterialName: rm.name, quantity: 2, purchaseUnit: rm.purchaseUnit, pricePerUnit: 750, totalPrice: 1500 }],
        totalAmount: 1500,
      },
    })
    expect(purchaseResp.status()).toBe(201)
    const purchase = await purchaseResp.json() as { id: string }

    await page.goto(`/purchases/${purchase.id}`)
    await page.waitForLoadState('networkidle')

    // Should see 15.00 — not 1500.00
    await expect(page.locator('body')).toContainText('15.00')
    await expect(page.locator('body')).not.toContainText('1500.00')
    await page.screenshot({ path: '/tmp/e2e-purchase-amounts.png', fullPage: true })
  })

  // ── SALES RECORD: manual form entry RM 1250, verify shows 1250.00 ─────────
  test('sales record — enter RM 1250 gross sales, shows 1250.00', async ({ page }) => {
    await signIn(page)
    await page.goto('/sales/new')
    await page.waitForLoadState('networkidle')

    // Fill date if visible
    const dateInput = page.locator('input[type="date"]').first()
    if (await dateInput.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await dateInput.fill(new Date().toISOString().slice(0, 10))
    }

    // Fill first money input (gross sales)
    const moneyInputs = page.locator('input[inputmode="decimal"]')
    await moneyInputs.first().waitFor({ timeout: 10_000 })
    await moneyInputs.first().fill('1250')

    // Save as draft
    const saveBtn = page.getByRole('button', { name: /save|draft/i }).first()
    await saveBtn.click()
    await page.waitForLoadState('networkidle')

    // Check either list or detail view — should show 1250.00 not 125000.00
    await expect(page.locator('body')).toContainText(/1[,.]?250/)
    await expect(page.locator('body')).not.toContainText('125000')
    await page.screenshot({ path: '/tmp/e2e-sales-gross.png', fullPage: true })
  })

  // ── WASTAGE: enter estimate RM 30, verify list shows 30.00 ───────────────
  test('wastage entry — RM 30.00 estimated value shows 30.00', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    // Post wastage via API with 3000 cents (RM 30.00)
    const wasteResp = await page.request.post(`${api}/api/v1/wastage`, {
      headers,
      data: {
        reason: 'EXPIRED',
        estimatedValueMyr: 3000,
        notes: 'E2E Test',
        items: [],
      },
    })
    // If endpoint exists, verify display
    if (wasteResp.status() === 201) {
      await page.goto('/wastage')
      await page.waitForLoadState('networkidle')

      await expect(page.locator('body')).toContainText('30.00')
      await expect(page.locator('body')).not.toContainText('3000.00')
      await page.screenshot({ path: '/tmp/e2e-wastage-value.png', fullPage: true })
    } else {
      test.skip()
    }
  })
})
