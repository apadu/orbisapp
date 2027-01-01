import { test, expect } from '@playwright/test'
import { setup, finished } from './fakes.js'

test('phone: home page, bottom navigation and the account offer', async ({ page }) => {
  const errors = await setup(page, { results: finished(4) })
  await page.goto('/')
  await expect(page.locator('h1').first()).toBeVisible()
  await expect(page.locator('.acct-nudge')).toBeVisible()
  expect(errors).toEqual([])
})

test('phone: a typed quiz can be answered', async ({ page }) => {
  await setup(page)
  await page.goto('/quiz/jp-quiz')
  const input = page.locator('input').first()
  await input.pressSequentially('Tokio', { delay: 30 })   // typed like a person; Romanian site → Romanian names
  await expect(page.locator('body')).toContainText(/1\s*\/\s*20/)
})

test('phone: the random button is in the top bar and nothing is pushed off screen', async ({ page }) => {
  await setup(page)
  await page.setViewportSize({ width: 360, height: 740 })
  for (const path of ['/', '/quiz', '/quiz/flag', '/play/distance']) {
    await page.goto(path)
    await expect(page.locator('.topbar-random')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.um-avatar')).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  }
  await page.goto('/')
  await page.locator('.topbar-random').tap()
  await expect(page).toHaveURL(/\/quiz\/[a-z0-9-]+$/)
})

// A finger, step by step: [y, ms to wait before it] …
async function swipe(page, x, points) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y == null ? [] : [{ x, y }] })
  const sent = [send('touchStart', points[0][0])]         // a flick (0 ms) goes out in one burst, however slow the page draws
  if (points[1][1]) await sent[0]
  for (const [y, ms] of points.slice(1)) { if (ms) await page.waitForTimeout(ms); sent.push(send('touchMove', y)); if (ms) await sent.at(-1) }
  return { to: (y) => send('touchMove', y), lift: () => Promise.all([...sent, send('touchEnd')]) }
}
const steps = (from, to, n, ms) => Array.from({ length: n + 1 }, (_, i) => [Math.round(from + (to - from) * i / n), i ? ms : 0])

test('phone: the game panel follows the finger and a flick moves it one stop', async ({ page }) => {
  test.slow()
  const errors = await setup(page)
  await page.goto('/play/name-all')
  const panel = page.locator('.panel-float'), shell = page.locator('.app-shell')
  await expect(page.locator('.sheet-handle')).toBeVisible()
  await expect(shell).toHaveClass(/sheet-peek/)
  const height = () => panel.evaluate(p => p.getBoundingClientRect().height)
  // standing still: the same height for 300 ms
  const settled = async () => { for (let a = -1, b = await height(); a !== b;) { await page.waitForTimeout(300); a = b; b = await height() } }
  await settled()
  const h0 = await height()
  const grip = await page.locator('.sheet-handle').boundingBox(), y = grip.y + grip.height / 2, x = grip.x + grip.width / 2

  // slowly: it stays under the finger, and goes back when the way was short
  let f = await swipe(page, x, steps(y, y - 60, 6, 30))
  const held = await height()
  expect(held).toBeGreaterThan(h0 + 20)
  await f.to(y - 90)
  expect(await height()).toBeCloseTo(held + 30, 0)
  await page.waitForTimeout(150)
  await f.lift()
  await expect(shell).toHaveClass(/sheet-peek/)
  await settled()
  expect(await height()).toBeCloseTo(h0, 0)

  // the same short way, but quick
  f = await swipe(page, x, steps(y, y - 60, 4, 0)); await f.lift()
  await expect(shell).toHaveClass(/sheet-full/)
  await expect.poll(height).toBeGreaterThan(h0 + 200)
  await settled()

  // from its title, not only from the handle
  const title = await panel.locator('h2, h1, .setup-title').first().boundingBox(), ty = title.y + title.height / 2
  f = await swipe(page, title.x + 20, steps(ty, ty + 60, 4, 0)); await f.lift()
  await expect(shell).toHaveClass(/sheet-peek/)
  await settled()

  // hard, down to the header; then up again from what's left of it
  f = await swipe(page, x, steps(y, y + 200, 4, 0)); await f.lift()
  await expect(shell).toHaveClass(/sheet-mini/)
  await settled()
  const left = await panel.boundingBox()
  f = await swipe(page, x, steps(left.y + 70, left.y + 10, 4, 0)); await f.lift()
  await expect(shell).toHaveClass(/sheet-(peek|full)/)
  await settled()

  const before = await shell.getAttribute('class')
  await page.locator('.sheet-handle').tap()
  await expect(shell).not.toHaveClass(before)
  expect(errors).toEqual([])
})

test('phone: the games sheet is put away with a flick, and comes back after a short pull', async ({ page }) => {
  await setup(page)
  await page.goto('/')
  const open = async () => { await page.locator('.mnav-btn').nth(1).tap(); await expect(page.locator('.mgs')).toBeVisible(); await page.waitForTimeout(350) }
  await open()
  const box = await page.locator('.mgs').boundingBox(), y = box.y + 40, x = box.x + 60
  let f = await swipe(page, x, steps(y, y + 70, 6, 30))
  const held = (await page.locator('.mgs').boundingBox()).y
  expect(held).toBeGreaterThan(box.y + 20)
  await f.to(y + 100)
  expect((await page.locator('.mgs').boundingBox()).y).toBeCloseTo(held + 30, 0)
  await page.waitForTimeout(150); await f.lift()
  await expect.poll(async () => (await page.locator('.mgs').boundingBox()).y).toBeCloseTo(box.y, 0)
  f = await swipe(page, x, steps(y, y + 70, 4, 0)); await f.lift()
  await expect(page.locator('.mgs')).toHaveCount(0)
  await open()                                              // and opens again, whole
  expect((await page.locator('.mgs').boundingBox()).y).toBeCloseTo(box.y, 0)
  await page.locator('.mgs-close').tap()
  await expect(page.locator('.mgs')).toHaveCount(0)
})

test('phone: the end of a quiz fits the screen, and a visa won comes from above its buttons', async ({ page }) => {
  await setup(page)
  await page.goto('/quiz/za-capitals')
  const input = page.locator('input').first()
  await input.click(); await input.press('Enter')
  for (const a of ['Bhisho', 'Bloemfontein', 'Johannesburg', 'Pietermaritzburg', 'Polokwane', 'Nelspruit', 'Mafikeng', 'Kimberley', 'Cape Town']) await input.fill(a)
  await expect(page.locator('.stamp-toast')).toContainText('Africa de Sud')
  const width = page.viewportSize().width, toast = await page.locator('.stamp-toast').boundingBox()
  for (const b of await page.locator('.tq-result-btns button').all()) {
    const box = await b.boundingBox()
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(box.y).toBeGreaterThan(toast.y + toast.height)
  }
})
