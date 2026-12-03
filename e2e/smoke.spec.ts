import { expect, test } from '@playwright/test'

const ROUTES = [
  '/',
  '/hardware',
  '/wiring',
  '/flash',
  '/setup',
  '/management',
  '/configuration',
  '/home-assistant',
  '/protocol',
  '/security',
  '/troubleshooting',
  '/releases',
  '/does-not-exist',
]

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]

for (const viewport of VIEWPORTS) {
  test.describe(`${String(viewport.width)}px`, () => {
    test.use({ viewport })

    for (const route of ROUTES) {
      test(`${route} renders without sideways scroll or console errors`, async ({ page }) => {
        const errors: string[] = []
        page.on('console', (msg) => {
          if (msg.type() === 'error') errors.push(msg.text())
        })
        page.on('pageerror', (err) => errors.push(err.message))

        await page.goto(route)
        await expect(page.locator('main')).toBeVisible()

        const overflow = await page.evaluate(() => {
          const root = document.scrollingElement
          return (root?.scrollWidth ?? 0) - window.innerWidth
        })
        expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(0)
        // /releases calls the GitHub proxy. Offline (no GitHub access) the proxy answers 502, and the
        // browser logs that as a resource error. That one message is expected; anything else still fails.
        const unexpected =
          route === '/releases' ? errors.filter((e) => !e.includes('status of 502')) : errors
        expect(unexpected).toEqual([])
        if (route === '/releases') {
          await expect(
            page.getByText(
              /Release list is unavailable|Loading releases|Flash this version|No firmware has been published/,
            ),
          ).toBeVisible()
        }
      })
    }
  })
}

test('bootstrap script alone applies the saved theme, before the app bundle runs', async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: 'light' })
  const page = await context.newPage()
  await context.addInitScript(() => {
    localStorage.setItem('zat-theme', 'dark')
  })
  // Block the app bundle so only /theme-init.js can have touched <html>.
  await page.route(/\/assets\/.*\.js$/, (route) => route.abort())
  await page.goto('/')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await context.close()
})

test('system dark applies without any saved choice', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' })
  const page = await context.newPage()
  await page.route(/\/assets\/.*\.js$/, (route) => route.abort())
  await page.goto('/')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await context.close()
})

test('theme toggle cycles and persists across reloads', async ({ page }) => {
  await page.goto('/')
  const toggle = page.getByRole('button', { name: /Theme: follow system/ })
  await toggle.click() // system → light
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await page.getByRole('button', { name: 'Theme: light' }).click() // light → dark
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('button', { name: 'Theme: dark' })).toBeVisible()
})
