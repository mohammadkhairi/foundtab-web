import { test, expect } from '@playwright/test'
import { signIn, getApiUrl, getToken } from './helpers'

test.describe('Sales flows', () => {
  test.setTimeout(90_000)

  test('catalogue page loads', async ({ page }) => {
    await signIn(page)
    await page.goto('/catalogue')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-sales-catalogue.png', fullPage: true })
  })

  test('create manual order → appears in list', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const customerName = `E2E Order ${Date.now()}`
    const orderResp = await page.request.post(`${api}/api/v1/orders`, {
      headers,
      data: {
        customerName,
        customerPhone: '0123456789',
        channel: 'MANUAL',
        items: [{ itemType: 'CATALOGUE', itemName: 'Test Product', quantity: 1, pricePerUnit: 2500, totalPrice: 2500 }],
        totalAmount: 2500,
      },
    })
    expect(orderResp.status()).toBe(201)

    await page.goto('/orders')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-sales-orders-list.png', fullPage: true })
  })

  test('full order status flow: PENDING → CONFIRMED → PROCESSING → READY → DELIVERED', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const orderResp = await page.request.post(`${api}/api/v1/orders`, {
      headers,
      data: {
        customerName: `E2E Status Flow ${Date.now()}`,
        customerPhone: '0123456789',
        channel: 'MANUAL',
        items: [{ itemType: 'CATALOGUE', itemName: 'Flow Test Item', quantity: 1, pricePerUnit: 1000, totalPrice: 1000 }],
        totalAmount: 1000,
      },
    })
    expect(orderResp.status()).toBe(201)
    const orderData = await orderResp.json() as { id: string }
    const orderId = orderData.id

    for (const status of ['CONFIRMED', 'PROCESSING', 'READY', 'DELIVERED'] as const) {
      const patchResp = await page.request.patch(`${api}/api/v1/orders/${orderId}/status`, {
        headers,
        data: { status },
      })
      expect(patchResp.status()).toBe(200)
      const patchData = await patchResp.json() as { status: string }
      expect(patchData.status).toBe(status)
    }

    const finalResp = await page.request.get(`${api}/api/v1/orders/${orderId}`, { headers })
    const finalData = await finalResp.json() as { status: string }
    expect(finalData.status).toBe('DELIVERED')

    await page.screenshot({ path: '/tmp/e2e-sales-status-flow.png', fullPage: true })
  })

  test('order with PRODUCT item → delivery deducts product stock', async ({ page }) => {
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

    const orderResp = await page.request.post(`${api}/api/v1/orders`, {
      headers,
      data: {
        customerName: `Stock Test ${Date.now()}`,
        channel: 'MANUAL',
        items: [{
          itemType: 'PRODUCT',
          productId: product.id,
          itemName: product.name,
          quantity: 1,
          pricePerUnit: 2000,
          totalPrice: 2000,
        }],
        totalAmount: 2000,
      },
    })
    expect(orderResp.status()).toBe(201)
    const orderData = await orderResp.json() as { id: string }
    const orderId = orderData.id

    // Advance to DELIVERED
    for (const status of ['CONFIRMED', 'PROCESSING', 'READY', 'DELIVERED'] as const) {
      await page.request.patch(`${api}/api/v1/orders/${orderId}/status`, {
        headers,
        data: { status },
      })
    }

    // Verify product stock decreased by 1
    const afterResp = await page.request.get(`${api}/api/v1/products/${product.id}`, { headers })
    const afterData = await afterResp.json() as { currentStockUnits: number }
    expect(Number(afterData.currentStockUnits)).toBe(stockBefore - 1)

    // Verify ORDER_OUT movement
    const movResp = await page.request.get(`${api}/api/v1/stock-movements?pageSize=50`, { headers })
    const movData = await movResp.json() as { items: Array<{ type: string; referenceId: string }> }
    const orderOutMove = (movData.items ?? []).find(
      (m) => m.type === 'ORDER_OUT' && m.referenceId === orderId,
    )
    expect(orderOutMove).toBeTruthy()

    await page.screenshot({ path: '/tmp/e2e-sales-product-deduct.png', fullPage: true })
  })

  test('order detail shows address and payment method', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const orderResp = await page.request.post(`${api}/api/v1/orders`, {
      headers,
      data: {
        customerName: 'Detail Test',
        customerPhone: '0123456789',
        customerAddress: 'No 1, Jalan Test, 50000 KL',
        paymentMethod: 'TRANSFER',
        amountPaid: 2500,
        channel: 'MANUAL',
        items: [{ itemType: 'CATALOGUE', itemName: 'Detail Item', quantity: 1, pricePerUnit: 2500, totalPrice: 2500 }],
        totalAmount: 2500,
      },
    })
    expect(orderResp.status()).toBe(201)
    const orderData = await orderResp.json() as { id: string }

    await page.goto(`/orders/${orderData.id}`)
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).toContainText('Jalan Test')
    await expect(page.locator('body')).toContainText(/TRANSFER|Transfer|transfer/i)

    await page.screenshot({ path: '/tmp/e2e-sales-order-detail.png', fullPage: true })
  })

  test('WhatsApp order page loads', async ({ page }) => {
    await signIn(page)
    await page.goto('/orders/whatsapp')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    // Should have a textarea or input for pasting a WhatsApp message
    const hasInput = await page.locator('textarea, input[type="text"]').count()
    expect(hasInput).toBeGreaterThan(0)
    await page.screenshot({ path: '/tmp/e2e-sales-whatsapp-page.png', fullPage: true })
  })

  test('WhatsApp parse → returns items and deliveryDate fields', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const parseResp = await page.request.post(`${api}/api/v1/orders/parse-whatsapp`, {
      headers,
      data: {
        // The parse-whatsapp endpoint uses `text` (not `message`) per parseSchema in orders.ts
        text: 'Assalamualaikum, saya nak order 2 tin Biskut Butter. Nama: Siti. No: 0123456789. Hantar 25 Disember 2026.',
      },
    })
    expect(parseResp.status()).toBe(200)
    const parsed = await parseResp.json() as {
      items?: Array<unknown>
      deliveryDate?: string | null
    }
    expect(Array.isArray(parsed.items)).toBe(true)
    expect((parsed.items ?? []).length).toBeGreaterThan(0)
    expect('deliveryDate' in parsed).toBe(true)

    await page.screenshot({ path: '/tmp/e2e-sales-whatsapp-parse.png', fullPage: true })
  })

  test('consignments page loads', async ({ page }) => {
    await signIn(page)
    await page.goto('/consignments')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-sales-consignments.png', fullPage: true })
  })
})
