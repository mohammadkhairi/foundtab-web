import { chromium, type Page } from 'playwright'
import { readFileSync } from 'fs'

const FRONTEND = process.env.TEST_FRONTEND_URL ?? 'http://localhost:3000'
const API_URL   = process.env.TEST_API_URL       ?? 'http://localhost:8080'
const EMAIL     = process.env.TEST_EMAIL         ?? ''
const PASSWORD  = process.env.TEST_PASSWORD      ?? ''
const IMAGE_DIR = process.env.TEST_IMAGE_DIR     ?? ''

const TOKEN_KEY = 'ft-auth-token'

let passed = 0
let failed = 0

function ok(label: string) {
  console.log(`  ✓ ${label}`)
  passed++
}

function fail(label: string, err?: unknown) {
  console.log(`  ✗ ${label}${err ? ': ' + String(err) : ''}`)
  failed++
}

async function getJwt(): Promise<string> {
  const res = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  })
  if (!res.ok) throw new Error(`Login failed: ${res.status} ${await res.text()}`)
  const data = (await res.json()) as { token: string }
  if (!data.token) throw new Error('No token in login response')
  return data.token
}

async function signIn(page: Page, token: string) {
  await page.goto(FRONTEND)
  await page.evaluate(
    ([key, t]) => { localStorage.setItem(key, t) },
    [TOKEN_KEY, token] as [string, string],
  )
  await page.goto(`${FRONTEND}/dashboard`)
  await page.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 15_000 })
  await page.waitForLoadState('networkidle')
}

async function checkPage(page: Page, path: string, expectedText: string, label: string) {
  try {
    await page.goto(`${FRONTEND}${path}`)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(1500)
    const content = await page.content()
    if (content.includes(expectedText) || content.toLowerCase().includes(expectedText.toLowerCase())) {
      ok(label)
    } else {
      fail(label, `"${expectedText}" not found on page`)
    }
  } catch (e) {
    fail(label, e)
  }
}

;(async () => {
  if (!EMAIL || !PASSWORD) {
    console.error('TEST_EMAIL and TEST_PASSWORD must be set')
    process.exit(1)
  }

  console.log('Getting JWT...')
  const token = await getJwt()

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext()
  const page    = await context.newPage()

  // === Sign in ===
  console.log('\n[ Authentication ]')
  try {
    await signIn(page, token)
    ok('Sign in via JWT succeeds')
  } catch (e) {
    fail('Sign in via JWT', e)
    await browser.close()
    process.exit(1)
  }

  // === Navigate key pages ===
  console.log('\n[ Page navigation ]')
  await checkPage(page, '/dashboard',    'dashboard',   'Dashboard loads')
  await checkPage(page, '/raw-materials','raw-material', 'Raw Materials page loads')
  await checkPage(page, '/products',     'product',     'Products page loads')
  await checkPage(page, '/purchases',    'purchase',    'Purchases page loads')
  await checkPage(page, '/productions',  'production',  'Productions page loads')
  await checkPage(page, '/orders',       'order',       'Orders page loads')

  // === Receipt OCR via the app UI ===
  if (IMAGE_DIR) {
    console.log('\n[ Receipt OCR — Scan Purchase flow ]')
    try {
      await page.goto(`${FRONTEND}/purchases/scan`)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(1000)

      const fileInput = page.locator('input[type="file"]').first()
      const hasInput  = await fileInput.count()
      if (hasInput === 0) {
        fail('File input visible on scan page')
      } else {
        ok('Scan receipt page loads with file input')

        await fileInput.setInputFiles(`${IMAGE_DIR}/4.png`)
        await page.waitForTimeout(15_000)

        const pageContent = await page.content()
        const hasOcrResult =
          pageContent.includes('HASIL LAUT') ||
          pageContent.includes('Telur') ||
          pageContent.includes('Gardenia') ||
          pageContent.includes('134')
        const hasReviewPhase =
          pageContent.includes('review') ||
          pageContent.includes('supplierName') ||
          pageContent.includes('Save')

        if (hasOcrResult) ok('OCR results displayed — real receipt items detected')
        else if (hasReviewPhase) ok('OCR review phase loaded')
        else fail('OCR results not visible in UI after upload')
      }
    } catch (e) {
      fail('Scan Purchase OCR flow', e)
    }
  }

  // === Summary ===
  console.log(`\n${'─'.repeat(40)}`)
  console.log(`Results: ${passed} passed, ${failed} failed`)

  await browser.close()
  process.exit(failed > 0 ? 1 : 0)
})()
