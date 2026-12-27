import { test, expect } from '@playwright/test'
import { signIn, getApiUrl, getToken } from './helpers'

test.describe('Production flows', () => {
  test.setTimeout(90_000)

  test('recipes list loads', async ({ page }) => {
    await signIn(page)
    await page.goto('/recipes')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-production-recipes.png', fullPage: true })
  })

  test('create production from recipe → stock moves correctly', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    // Get a recipe
    const recipeResp = await page.request.get(`${api}/api/v1/recipes`, { headers })
    const recipeData = await recipeResp.json() as {
      items: Array<{
        id: string
        name: string
        ingredients: Array<{ rawMaterialId: string; quantityBaseUnit: number }>
        outputs: Array<{ productId: string; quantityPerBatch: number }>
      }>
    }
    const recipes = recipeData.items ?? []
    if (recipes.length === 0) {
      test.skip()
      return
    }

    const recipe = recipes[0]

    // Top up stock for all ingredients so production can proceed
    for (const ing of recipe.ingredients ?? []) {
      const rmResp = await page.request.get(`${api}/api/v1/raw-materials/${ing.rawMaterialId}`, { headers })
      const rmData = await rmResp.json() as { name: string; purchaseUnit: string; currentStockBaseUnit: number }
      const needed = Number(ing.quantityBaseUnit)
      const current = Number(rmData.currentStockBaseUnit)
      if (current < needed) {
        const topUp = needed * 10
        const draftResp = await page.request.post(`${api}/api/v1/purchases`, {
          headers,
          data: {
            supplierName: 'E2E Stock Top-up',
            receiptDate: new Date().toISOString().slice(0, 10),
            items: [{ rawMaterialId: ing.rawMaterialId, rawMaterialName: rmData.name, quantity: topUp, purchaseUnit: rmData.purchaseUnit, pricePerUnit: 100, totalPrice: topUp * 100 }],
            totalAmount: topUp * 100,
          },
        })
        if (draftResp.status() === 201) {
          const draft = await draftResp.json() as { id: string }
          await page.request.post(`${api}/api/v1/purchases/${draft.id}/submit`, { headers })
        }
      }
    }

    // Record initial raw material stocks for all ingredients
    type StockMap = Record<string, number>
    const rmStockBefore: StockMap = {}
    for (const ing of recipe.ingredients ?? []) {
      const rmResp = await page.request.get(`${api}/api/v1/raw-materials/${ing.rawMaterialId}`, { headers })
      const rmData = await rmResp.json() as { currentStockBaseUnit: number }
      rmStockBefore[ing.rawMaterialId] = rmData.currentStockBaseUnit
    }

    // Record initial product stock for the first output
    const firstOutput = (recipe.outputs ?? [])[0]
    let productStockBefore = 0
    if (firstOutput) {
      const prodResp = await page.request.get(`${api}/api/v1/products/${firstOutput.productId}`, { headers })
      const prodData = await prodResp.json() as { currentStockUnits: number }
      productStockBefore = prodData.currentStockUnits
    }

    // Create production
    const createResp = await page.request.post(`${api}/api/v1/productions`, {
      headers,
      data: { recipeId: recipe.id, batchCount: 1 },
    })
    expect(createResp.status()).toBe(201)
    const createData = await createResp.json() as { id: string }
    const productionId = createData.id
    expect(productionId).toBeTruthy()

    // Complete production
    const completeResp = await page.request.post(`${api}/api/v1/productions/${productionId}/complete`, {
      headers,
    })
    expect(completeResp.status()).toBe(200)

    // Verify ingredient stocks decreased
    for (const ing of recipe.ingredients ?? []) {
      const afterResp = await page.request.get(`${api}/api/v1/raw-materials/${ing.rawMaterialId}`, { headers })
      const afterData = await afterResp.json() as { currentStockBaseUnit: number }
      const expectedDecrease = ing.quantityBaseUnit * 1 // batchCount=1
      const actualDecrease = rmStockBefore[ing.rawMaterialId] - afterData.currentStockBaseUnit
      expect(actualDecrease).toBeCloseTo(expectedDecrease, 2)
    }

    // Verify product stock increased
    if (firstOutput) {
      const afterProdResp = await page.request.get(`${api}/api/v1/products/${firstOutput.productId}`, { headers })
      const afterProdData = await afterProdResp.json() as { currentStockUnits: number }
      expect(Number(afterProdData.currentStockUnits)).toBeGreaterThan(Number(productStockBefore))
    }

    // Verify stock movements exist
    const movResp = await page.request.get(`${api}/api/v1/stock-movements?pageSize=100`, { headers })
    const movData = await movResp.json() as { items: Array<{ type: string; referenceId: string }> }
    const movements = movData.items ?? []

    const hasProductionOut = movements.some(
      (m) => m.type === 'PRODUCTION_OUT' && m.referenceId === productionId,
    )
    expect(hasProductionOut).toBe(true)

    if (firstOutput) {
      const hasProductionIn = movements.some(
        (m) => m.type === 'PRODUCTION_IN' && m.referenceId === productionId,
      )
      expect(hasProductionIn).toBe(true)
    }

    await page.screenshot({ path: '/tmp/e2e-production-complete.png', fullPage: true })
  })

  test('production linked to order → completing advances order status', async ({ page }) => {
    const api = getApiUrl()
    await signIn(page)
    const token = await getToken(page)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    // Need at least one recipe with ingredients
    const recipeResp = await page.request.get(`${api}/api/v1/recipes`, { headers })
    const recipeData = await recipeResp.json() as {
      items: Array<{ id: string; ingredients: Array<{ rawMaterialId: string; quantityBaseUnit: number }> }>
    }
    if ((recipeData.items ?? []).length === 0) {
      test.skip()
      return
    }
    const recipe = recipeData.items[0]
    const recipeId = recipe.id

    // Top up stock for all ingredients so production can proceed
    for (const ing of recipe.ingredients ?? []) {
      const rmResp = await page.request.get(`${api}/api/v1/raw-materials/${ing.rawMaterialId}`, { headers })
      const rmData = await rmResp.json() as { name: string; purchaseUnit: string; currentStockBaseUnit: number }
      const needed = Number(ing.quantityBaseUnit)
      const current = Number(rmData.currentStockBaseUnit)
      if (current < needed) {
        const topUp = needed * 10
        const draftResp = await page.request.post(`${api}/api/v1/purchases`, {
          headers,
          data: {
            supplierName: 'E2E Stock Top-up',
            receiptDate: new Date().toISOString().slice(0, 10),
            items: [{ rawMaterialId: ing.rawMaterialId, rawMaterialName: rmData.name, quantity: topUp, purchaseUnit: rmData.purchaseUnit, pricePerUnit: 100, totalPrice: topUp * 100 }],
            totalAmount: topUp * 100,
          },
        })
        if (draftResp.status() === 201) {
          const draft = await draftResp.json() as { id: string }
          await page.request.post(`${api}/api/v1/purchases/${draft.id}/submit`, { headers })
        }
      }
    }

    // Create an order
    const orderResp = await page.request.post(`${api}/api/v1/orders`, {
      headers,
      data: {
        customerName: `Production Test ${Date.now()}`,
        channel: 'MANUAL',
        items: [{ itemType: 'CATALOGUE', itemName: 'Test', quantity: 1, pricePerUnit: 2000, totalPrice: 2000 }],
        totalAmount: 2000,
      },
    })
    expect(orderResp.status()).toBe(201)
    const orderData = await orderResp.json() as { id: string }
    const orderId = orderData.id

    // Advance to CONFIRMED
    await page.request.patch(`${api}/api/v1/orders/${orderId}/status`, {
      headers,
      data: { status: 'CONFIRMED' },
    })

    // Create production linked to order
    const prodResp = await page.request.post(`${api}/api/v1/productions`, {
      headers,
      data: { recipeId, batchCount: 1, orderId },
    })
    expect(prodResp.status()).toBe(201)
    const prodData = await prodResp.json() as { id: string }

    // Complete production
    const completeResp = await page.request.post(`${api}/api/v1/productions/${prodData.id}/complete`, {
      headers,
    })
    expect(completeResp.status()).toBe(200)

    // Poll order status — backend advances asynchronously (fire-and-forget)
    let finalStatus = 'CONFIRMED'
    for (let i = 0; i < 8; i++) {
      const r = await page.request.get(`${api}/api/v1/orders/${orderId}`, { headers })
      const d = await r.json() as { status: string }
      finalStatus = d.status
      if (finalStatus !== 'CONFIRMED') break
      await page.waitForTimeout(300)
    }
    expect(['PROCESSING', 'READY', 'DELIVERED']).toContain(finalStatus)

    await page.screenshot({ path: '/tmp/e2e-production-linked-order.png', fullPage: true })
  })
})
