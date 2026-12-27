import { request } from '@playwright/test'
import * as fs from 'fs'
import { fileURLToPath } from 'url'
import * as path from 'path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const AUTH_DIR = path.join(__dirname, '.auth')
const TOKEN_FILE = path.join(AUTH_DIR, 'token.json')

const SEED_RM_NAME = 'E2E Flour'
const SEED_PRODUCT_NAME = 'E2E Croissant'
const SEED_RECIPE_NAME = 'E2E Croissant Recipe'
const STOCK_TOP_UP_THRESHOLD = 2000 // grams — top up if below this

export default async function globalSetup() {
  const apiUrl = process.env.TEST_API_URL ?? 'http://localhost:8080'
  const email = process.env.TEST_EMAIL ?? 'e2e-test@foundtab.com'
  const password = process.env.TEST_PASSWORD ?? ''
  const adminKey = process.env.ADMIN_API_KEY ?? 'a0faa57d9f39abfe63f8f2b9e82b37993700e85fa8c87039edac240a69e1a0bc'

  fs.mkdirSync(AUTH_DIR, { recursive: true })

  const ctx = await request.newContext()

  try {
    // Try login; if user doesn't exist, create org + user first
    let resp = await ctx.post(`${apiUrl}/api/v1/auth/login`, {
      data: { email, password },
    })

    if (!resp.ok()) {
      // Create org
      const orgResp = await ctx.post(`${apiUrl}/api/admin/orgs`, {
        data: { name: 'E2E Test Bakery', plan: 'STARTER', contactEmail: email },
        headers: { 'x-admin-key': adminKey },
      })
      const org = await orgResp.json() as { id: string }

      // Create OWNER user
      await ctx.post(`${apiUrl}/api/admin/orgs/${org.id}/members/create-user`, {
        data: { email, password, firstName: 'E2E', lastName: 'Tester', role: 'OWNER' },
        headers: { 'x-admin-key': adminKey },
      })

      // Create MEMBER user
      await ctx.post(`${apiUrl}/api/admin/orgs/${org.id}/members/create-user`, {
        data: {
          email: 'e2e-member@foundtab.com',
          password,
          firstName: 'E2E',
          lastName: 'Member',
          role: 'MEMBER',
        },
        headers: { 'x-admin-key': adminKey },
      })

      resp = await ctx.post(`${apiUrl}/api/v1/auth/login`, { data: { email, password } })
    }

    const data = await resp.json() as { token?: string; orgId?: string }
    if (data.token) {
      fs.writeFileSync(TOKEN_FILE, JSON.stringify({ token: data.token, email, apiUrl }))
    }

    if (!data.token) return

    const authHeaders = {
      Authorization: `Bearer ${data.token}`,
      'Content-Type': 'application/json',
    }

    // Resolve orgId for admin calls
    const meResp = await ctx.get(`${apiUrl}/api/v1/auth/me`, { headers: authHeaders })
    const me = await meResp.json() as { orgId?: string }
    const orgId = me.orgId
    if (!orgId) return

    // Upgrade to GROWTH plan so data_export and whatsapp_parser features are available
    await ctx.patch(`${apiUrl}/api/admin/orgs/${orgId}/plan`, {
      data: { plan: 'GROWTH' },
      headers: { 'x-admin-key': adminKey },
    })

    // ── Seed inventory data ───────────────────────────────────────────────────
    // Find or create the seed raw material
    const rmListResp = await ctx.get(`${apiUrl}/api/v1/raw-materials?pageSize=100`, { headers: authHeaders })
    const rmList = await rmListResp.json() as { items: Array<{ id: string; name: string; currentStockBaseUnit: string | number }> }
    let seedRm = (rmList.items ?? []).find((r) => r.name === SEED_RM_NAME)

    if (!seedRm) {
      const createResp = await ctx.post(`${apiUrl}/api/v1/raw-materials`, {
        headers: authHeaders,
        data: { name: SEED_RM_NAME, purchaseUnit: 'kg', baseUnit: 'g', conversionFactor: 1000 },
      })
      seedRm = await createResp.json() as { id: string; name: string; currentStockBaseUnit: string | number }
    }

    // Top up RM stock if below threshold (stock consumed by production/wastage tests)
    const currentStock = Number(seedRm.currentStockBaseUnit ?? 0)
    if (currentStock < STOCK_TOP_UP_THRESHOLD) {
      const purchaseResp = await ctx.post(`${apiUrl}/api/v1/purchases`, {
        headers: authHeaders,
        data: {
          supplierName: 'E2E Supplier',
          receiptDate: new Date().toISOString().slice(0, 10),
          items: [{ rawMaterialId: seedRm.id, rawMaterialName: SEED_RM_NAME, quantity: 10, purchaseUnit: 'kg', pricePerUnit: 800, totalPrice: 8000 }],
          totalAmount: 8000,
        },
      })
      const purchase = await purchaseResp.json() as { id?: string }
      if (purchase.id) {
        await ctx.post(`${apiUrl}/api/v1/purchases/${purchase.id}/submit`, { headers: authHeaders })
      }
    }

    // Find or create the seed product
    const prodListResp = await ctx.get(`${apiUrl}/api/v1/products?pageSize=100`, { headers: authHeaders })
    const prodList = await prodListResp.json() as { items: Array<{ id: string; name: string }> }
    let seedProduct = (prodList.items ?? []).find((p) => p.name === SEED_PRODUCT_NAME)

    if (!seedProduct) {
      const createResp = await ctx.post(`${apiUrl}/api/v1/products`, {
        headers: authHeaders,
        data: { name: SEED_PRODUCT_NAME, unit: 'pcs' },
      })
      seedProduct = await createResp.json() as { id: string; name: string }
    }

    // Find or create the seed recipe
    const recipeListResp = await ctx.get(`${apiUrl}/api/v1/recipes?pageSize=100`, { headers: authHeaders })
    const recipeList = await recipeListResp.json() as { items: Array<{ id: string; name: string }> }
    const seedRecipeExists = (recipeList.items ?? []).some((r) => r.name === SEED_RECIPE_NAME)

    if (!seedRecipeExists) {
      await ctx.post(`${apiUrl}/api/v1/recipes`, {
        headers: authHeaders,
        data: {
          name: SEED_RECIPE_NAME,
          ingredients: [{ rawMaterialId: seedRm.id, quantityBaseUnit: 100 }],
          outputs: [{ productId: seedProduct.id, quantityPerBatch: 5 }],
        },
      })
    }
  } finally {
    await ctx.dispose()
  }
}
