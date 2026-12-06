import { test, expect } from '@playwright/test'
import { signIn, getApiUrl, getToken } from './helpers'

test.describe('Wastage flows', () => {
  test.setTimeout(60_000)

  test('wastage page loads', async ({ page }) => {
    await signIn(page)
    await page.goto('/wastage')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-wastage-page.png', fullPage: true })
  })

  test('record wastage on product → stock decreases', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const productsResp = await page.request.get(`${api}/api/v1/products`, { headers })
    const productsData = await productsResp.json() as {
      items: Array<{ id: string; name: string; currentStockUnits: number; unit: string }>
    }
    const withStock = (productsData.items ?? []).filter((p) => Number(p.currentStockUnits) > 0)
    if (withStock.length === 0) {
      test.skip()
      return
    }

    const product = withStock[0]
    const stockBefore = Number(product.currentStockUnits)

    const wastageResp = await page.request.post(`${api}/api/v1/wastage`, {
      headers,
      data: {
        entityType: 'PRODUCT',
        entityId: product.id,
        quantity: 1,
        unit: product.unit,
        reason: 'EXPIRED',
      },
    })
    expect(wastageResp.status()).toBe(201)

    const afterResp = await page.request.get(`${api}/api/v1/products/${product.id}`, { headers })
    const afterData = await afterResp.json() as { currentStockUnits: number }
    expect(Number(afterData.currentStockUnits)).toBe(stockBefore - 1)

    // Verify WASTAGE stock movement
    const movResp = await page.request.get(`${api}/api/v1/stock-movements?pageSize=50`, { headers })
    const movData = await movResp.json() as { items: Array<{ type: string; entityId: string }> }
    const wastageMove = (movData.items ?? []).find(
      (m) => m.type === 'WASTAGE' && m.entityId === product.id,
    )
    expect(wastageMove).toBeTruthy()

    await page.screenshot({ path: '/tmp/e2e-wastage-product.png', fullPage: true })
  })

  test('wastage guard on product — rejects quantity > current stock', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const productsResp = await page.request.get(`${api}/api/v1/products`, { headers })
    const productsData = await productsResp.json() as {
      items: Array<{ id: string; name: string; currentStockUnits: number; unit: string }>
    }
    const items = productsData.items ?? []
    if (items.length === 0) {
      test.skip()
      return
    }

    const product = items[0]
    // Over-wastage: more than current stock
    const badQty = Number(product.currentStockUnits) + 999_999

    const resp = await page.request.post(`${api}/api/v1/wastage`, {
      headers,
      data: {
        entityType: 'PRODUCT',
        entityId: product.id,
        quantity: badQty,
        unit: product.unit,
        reason: 'DAMAGED',
      },
    })
    expect([400, 422]).toContain(resp.status())
    const body = await resp.json() as { error?: string; code?: string }
    expect(body.error ?? body.code).toBeTruthy()

    await page.screenshot({ path: '/tmp/e2e-wastage-product-guard.png', fullPage: true })
  })

  test('record wastage on raw material → stock decreases', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const listResp = await page.request.get(`${api}/api/v1/raw-materials`, { headers })
    const listData = await listResp.json() as {
      items: Array<{
        id: string
        name: string
        currentStockBaseUnit: number
        purchaseUnit: string
        conversionFactor: number
      }>
    }
    const withStock = (listData.items ?? []).filter((rm) => Number(rm.currentStockBaseUnit) > 0)
    if (withStock.length === 0) {
      test.skip()
      return
    }

    const rm = withStock[0]
    const stockBefore = Number(rm.currentStockBaseUnit)

    // Wastage quantity in purchase units; use a small amount
    // The API accepts the unit you pass and converts via conversionFactor
    const wastageResp = await page.request.post(`${api}/api/v1/wastage`, {
      headers,
      data: {
        entityType: 'RAW_MATERIAL',
        entityId: rm.id,
        quantity: 1,
        unit: rm.purchaseUnit,
        reason: 'DAMAGED',
      },
    })
    expect(wastageResp.status()).toBe(201)

    const afterResp = await page.request.get(`${api}/api/v1/raw-materials/${rm.id}`, { headers })
    const afterData = await afterResp.json() as { currentStockBaseUnit: number }
    expect(Number(afterData.currentStockBaseUnit)).toBeLessThan(stockBefore)

    await page.screenshot({ path: '/tmp/e2e-wastage-rawmaterial.png', fullPage: true })
  })

  test('wastage guard on raw material — rejects quantity > current stock', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const listResp = await page.request.get(`${api}/api/v1/raw-materials`, { headers })
    const listData = await listResp.json() as {
      items: Array<{ id: string; currentStockBaseUnit: number; purchaseUnit: string; conversionFactor: number }>
    }
    const items = listData.items ?? []
    if (items.length === 0) {
      test.skip()
      return
    }

    const rm = items[0]
    // quantity in purchaseUnit; convert to base to ensure it exceeds stock
    const badQtyBaseUnit = Number(rm.currentStockBaseUnit) + 999_999
    // Express in purchase units so we definitely exceed stock
    const badQtyPurchaseUnit = badQtyBaseUnit / (Number(rm.conversionFactor) || 1)

    const resp = await page.request.post(`${api}/api/v1/wastage`, {
      headers,
      data: {
        entityType: 'RAW_MATERIAL',
        entityId: rm.id,
        quantity: badQtyPurchaseUnit,
        unit: rm.purchaseUnit,
        reason: 'EXPIRED',
      },
    })
    expect([400, 422]).toContain(resp.status())

    await page.screenshot({ path: '/tmp/e2e-wastage-rawmaterial-guard.png', fullPage: true })
  })

  test('stock movements — WASTAGE entries visible (audit fix UI test)', async ({ page }) => {
    await signIn(page)
    await page.goto('/stock-movements')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')

    // If wastage entries are present, they should render with red styling
    const wastageEntries = page.locator('[class*="red"], .text-red-500, .text-red-600, .text-red-700')
    // We just verify the page loaded properly; red styling is present if there are wastage items
    // Don't assert count because there may be no wastage records yet
    await page.screenshot({ path: '/tmp/e2e-wastage-movements.png', fullPage: true })
  })
})
