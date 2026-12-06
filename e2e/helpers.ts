import { expect, type Page } from '@playwright/test'
import * as fs from 'fs'
import { fileURLToPath } from 'url'
import * as path from 'path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const TEST_EMAIL = process.env.TEST_EMAIL ?? 'e2e-test@foundtab.com'
const TEST_PASSWORD = process.env.TEST_PASSWORD ?? ''

function readSavedToken(): string | null {
  try {
    const file = path.join(__dirname, '.auth', 'token.json')
    const { token } = JSON.parse(fs.readFileSync(file, 'utf-8')) as { token: string }
    return token
  } catch {
    return null
  }
}

export function getApiUrl(): string {
  return process.env.TEST_API_URL ?? 'http://localhost:8080'
}

export function getAdminKey(): string {
  return process.env.ADMIN_API_KEY ?? 'a0faa57d9f39abfe63f8f2b9e82b37993700e85fa8c87039edac240a69e1a0bc'
}

export async function getToken(page: Page): Promise<string> {
  const token = await page.evaluate(() => localStorage.getItem('ft-auth-token'))
  if (!token) throw new Error('ft-auth-token not found in localStorage')
  return token
}

async function doLogin(page: Page) {
  await page.goto('/sign-in')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 15_000 })
  await page.locator('input[type="email"]').fill(TEST_EMAIL)
  await page.locator('input[type="password"]').fill(TEST_PASSWORD)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(url => !url.toString().includes('/sign-in'), { timeout: 20_000 })
}

export async function signIn(page: Page) {
  const saved = readSavedToken()
  if (saved) {
    // Inject token directly — avoids rate-limited login form
    await page.goto('/sign-in')
    await page.evaluate((t) => {
      localStorage.setItem('ft-auth-token', t)
      localStorage.setItem('ft-onboarding-done', '1')
    }, saved)
    await page.goto('/dashboard')
    await page.waitForLoadState('networkidle')
    return
  }
  // Fallback: UI login (used only when globalSetup hasn't run or token save failed)
  await doLogin(page)
  await page.evaluate(() => localStorage.setItem('ft-onboarding-done', '1'))
  await page.goto('/dashboard')
  await page.waitForLoadState('networkidle')
}

export async function signInOnly(page: Page) {
  await doLogin(page)
}

type ModuleOverride = Partial<{
  flagEnabled: boolean
  tierAccessible: boolean
  accessible: boolean
}>

export function buildFlagsResponse(overrides: Record<string, ModuleOverride> = {}) {
  const defaults = [
    { key: 'dashboard',    label: 'Summary Dashboard', requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
    { key: 'purchases',    label: 'Purchases',          requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
    { key: 'rawMaterials', label: 'Raw Materials',      requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
    { key: 'products',     label: 'Products / SKU',     requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
    { key: 'recipes',      label: 'Recipes / Costing',  requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
    { key: 'orders',       label: 'Orders / Sales',     requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
    { key: 'productions',  label: 'Productions',        requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
    { key: 'wastageReport',label: 'Wastage Report',     requiredTier: 'GROWTH',  flagEnabled: true,  tierAccessible: false, accessible: false },
  ]
  return {
    plan: 'STARTER' as const,
    modules: defaults.map((mod) => ({ ...mod, ...(overrides[mod.key] ?? {}) })),
  }
}
