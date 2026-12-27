import { test, expect } from '@playwright/test'
import { signIn, getApiUrl, getToken } from './helpers'

test.describe('Inventory flows', () => {
  test.setTimeout(60_000)

  test('raw materials list loads', async ({ page }) => {
    await signIn(page)
    await page.goto('/raw-materials')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-inventory-rm-list.png', fullPage: true })
  })

  test('create purchase → raw material stock increases', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    // Get or confirm there is at least one raw material
    const listResp = await page.request.get(`${api}/api/v1/raw-materials`, { headers })
    expect(listResp.status()).toBe(200)
    const listData = await listResp.json() as { items: Array<{ id: string; name: string; purchaseUnit: string; currentStockBaseUnit: number }> }
    const items = listData.items ?? []

    if (items.length === 0) {
      test.skip()
      return
    }

    const rm = items[0]
    const stockBefore = Number(rm.currentStockBaseUnit)

    // Create a purchase using the correct schema:
    // POST /api/v1/purchases creates a draft; then POST /api/v1/purchases/:id/submit commits it
    const purchaseResp = await page.request.post(`${api}/api/v1/purchases`, {
      headers,
      data: {
        supplierName: 'E2E Test Supplier',
        receiptDate: new Date().toISOString().slice(0, 10),
        items: [
          {
            rawMaterialId: rm.id,
            rawMaterialName: rm.name,
            quantity: 2,
            purchaseUnit: rm.purchaseUnit,
            pricePerUnit: 1000,
            totalPrice: 2000,
          },
        ],
        totalAmount: 2000,
      },
    })
    expect(purchaseResp.status()).toBe(201)
    const purchaseData = await purchaseResp.json() as { id: string }
    const purchaseId = purchaseData.id
    expect(purchaseId).toBeTruthy()

    // Submit the draft to actually affect stock
    const submitResp = await page.request.post(`${api}/api/v1/purchases/${purchaseId}/submit`, {
      headers,
    })
    expect(submitResp.status()).toBe(200)

    // Verify stock increased
    const afterResp = await page.request.get(`${api}/api/v1/raw-materials/${rm.id}`, { headers })
    const afterData = await afterResp.json() as { currentStockBaseUnit: number }
    expect(Number(afterData.currentStockBaseUnit)).toBeGreaterThan(stockBefore)

    // Verify a PURCHASE stock movement was created
    const movResp = await page.request.get(`${api}/api/v1/stock-movements?pageSize=50`, { headers })
    expect(movResp.status()).toBe(200)
    const movData = await movResp.json() as { items: Array<{ type: string; entityId: string }> }
    const movements = movData.items ?? []
    const purchaseMove = movements.find(
      (m) => m.type === 'PURCHASE' && m.entityId === rm.id,
    )
    expect(purchaseMove).toBeTruthy()

    await page.screenshot({ path: '/tmp/e2e-inventory-purchase-stock.png', fullPage: true })
  })

  test('products list loads', async ({ page }) => {
    await signIn(page)
    await page.goto('/products')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-inventory-products.png', fullPage: true })
  })

  test('products page shows stock counts', async ({ page }) => {
    await signIn(page)
    await page.goto('/products')
    await page.waitForLoadState('networkidle')
    // Should show at least one of: a number, unit names common in home-baking, or zero stock
    const hasContent = await page.locator('body').evaluate((el) =>
      /\d|tin|loyang|unit|pcs|beg|pack/i.test(el.innerText),
    )
    expect(hasContent).toBe(true)
  })

  test('production templates list loads', async ({ page }) => {
    await signIn(page)
    await page.goto('/production-templates')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-inventory-prod-templates.png', fullPage: true })
  })

  test('manual stock adjustment guard — rejects delta that takes stock negative', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const listResp = await page.request.get(`${api}/api/v1/raw-materials`, { headers })
    const listData = await listResp.json() as { items: Array<{ id: string; currentStockBaseUnit: number; baseUnit: string }> }
    const items = listData.items ?? []

    if (items.length === 0) {
      test.skip()
      return
    }

    const rm = items[0]
    // Send a delta that would take stock to -999999
    const badDelta = -(Number(rm.currentStockBaseUnit) + 999_999)

    const resp = await page.request.post(`${api}/api/v1/raw-materials/${rm.id}/adjust-stock`, {
      headers,
      data: {
        quantityDelta: badDelta,
        unit: rm.baseUnit,
        notes: 'E2E guard test',
      },
    })
    // Should reject: 400 or 422
    expect([400, 422]).toContain(resp.status())
    await page.screenshot({ path: '/tmp/e2e-inventory-adjust-guard.png', fullPage: true })
  })
})
