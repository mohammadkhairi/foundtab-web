import { test, expect } from '@playwright/test'
import { signIn, getApiUrl, getAdminKey, getToken, TEST_EMAIL } from './helpers'

test.describe('Auth flows', () => {
  test.setTimeout(60_000)

  test('sign in → JWT stored, dashboard loads, URL not /sign-in', async ({ page }) => {
    await signIn(page)
    const token = await page.evaluate(() => localStorage.getItem('ft-auth-token'))
    expect(token).toBeTruthy()
    expect(page.url()).not.toContain('/sign-in')
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    await page.screenshot({ path: '/tmp/e2e-auth-signin.png', fullPage: true })
  })

  test('wrong password → error visible in page body', async ({ page }) => {
    await page.goto('/sign-in')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 15_000 })
    await page.locator('input[type="email"]').fill(TEST_EMAIL)
    await page.locator('input[type="password"]').fill('WrongPassword999!')
    await page.locator('button[type="submit"]').click()
    // Should show an error message in the body
    // Error shown can be UNAUTHORISED, Too many requests, or similar
    await expect(page.locator('body')).toContainText(/invalid|incorrect|wrong|error|UNAUTHORISED|unauthorised|too many|requests/i, { timeout: 10_000 })
    await page.screenshot({ path: '/tmp/e2e-auth-wrong-password.png', fullPage: true })
  })

  test('expired JWT → redirect to /sign-in', async ({ page }) => {
    await signIn(page)
    // Build a fake expired token using the same technique the client uses to decode
    await page.evaluate(() => {
      const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
      // exp=1000 is 1970 — firmly in the past
      const payload = btoa(
        JSON.stringify({ sub: 'test', orgId: 'test', email: 'test@test.com', role: 'OWNER', iat: 1000, exp: 1000 }),
      )
      const expiredToken = `${header}.${payload}.fakesig`
      localStorage.setItem('ft-auth-token', expiredToken)
    })
    await page.goto('/dashboard')
    await page.waitForURL((url) => url.toString().includes('/sign-in'), { timeout: 10_000 })
    expect(page.url()).toContain('/sign-in')
    await page.screenshot({ path: '/tmp/e2e-auth-expired.png', fullPage: true })
  })

  test('create MEMBER user, sign in as MEMBER, dashboard loads', async ({ page }) => {
    const api = getApiUrl()
    const adminKey = getAdminKey()

    // Sign in as owner to get token + orgId
    await signIn(page)
    const ownerToken = await getToken(page)

    const meResp = await page.request.get(`${api}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const meData = await meResp.json() as { orgId: string }
    const orgId = meData.orgId
    expect(orgId).toBeTruthy()

    // Create a MEMBER user via admin endpoint
    const memberEmail = `e2e-member-${Date.now()}@foundtab.com`
    const memberPassword = 'FoundTab@Member2024!'
    const createResp = await page.request.post(`${api}/api/admin/orgs/${orgId}/members/create-user`, {
      headers: { 'x-admin-key': adminKey, 'Content-Type': 'application/json' },
      data: {
        email: memberEmail,
        password: memberPassword,
        firstName: 'E2E',
        lastName: 'Member',
        role: 'MEMBER',
      },
    })
    expect(createResp.status()).toBe(201)

    // Sign in as MEMBER via API (avoid rate limiter)
    const memberLoginResp = await page.request.post(`${api}/api/v1/auth/login`, {
      data: { email: memberEmail, password: memberPassword },
    })
    expect(memberLoginResp.status()).toBe(200)
    const memberLoginData = await memberLoginResp.json() as { token: string }

    await page.goto('/sign-in')
    await page.evaluate((t) => {
      localStorage.setItem('ft-auth-token', t)
      localStorage.setItem('ft-onboarding-done', '1')
    }, memberLoginData.token)
    await page.goto('/dashboard')
    await page.waitForLoadState('networkidle')

    // Dashboard should load without errors
    await expect(page.locator('body')).not.toContainText('Something went wrong')
    expect(page.url()).not.toContain('/sign-in')

    // MEMBER can read raw materials
    const memberToken = await getToken(page)
    const rmResp = await page.request.get(`${api}/api/v1/raw-materials`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    })
    expect(rmResp.status()).toBe(200)

    await page.screenshot({ path: '/tmp/e2e-auth-member-dashboard.png', fullPage: true })
  })
})
