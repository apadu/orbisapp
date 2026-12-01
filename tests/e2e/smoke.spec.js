import { test, expect } from '@playwright/test'
import { setup, createRealtime, createParty, finished } from './fakes.js'

// A saved session and a profile row: the page starts signed in as `name`
async function signInAs(page, name, lang) {
  await page.route('**/rest/v1/profiles**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u-host', username: name }) }))
  await page.addInitScript(([n, l]) => {
    const user = { id: 'u-host', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', user_metadata: { username: n, ...(l ? { lang: l } : {}) }, app_metadata: {} }
    const session = JSON.stringify({ access_token: 'x', refresh_token: 'y', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })
    // the storage key holds the Supabase project's id: the real one locally, the placeholder one on GitHub
    for (const ref of ['xgvbzdmlwcisczxghlyw', 'e2e-test']) localStorage.setItem(`sb-${ref}-auth-token`, session)
  }, [name, lang])
}

test('home page loads without errors', async ({ page }) => {
  const errors = await setup(page)
  await page.goto('/')
  await expect(page.locator('h1').first()).toBeVisible()
  await expect(page.locator('.hp2-ticket')).toHaveCount(2)   // daily quiz, grid
  await expect(page.locator('.hp2-mp-card')).toHaveCount(4)  // the multiplayer games
  await expect(page.locator('.hp2-card').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('the main pages open without errors', async ({ page }) => {
  const errors = await setup(page)
  for (const path of ['/quiz', '/countries', '/countries/romania', '/play/mountains', '/play/name-all', '/profile', '/privacy', '/quiz/duel', '/grid']) {
    await page.goto(path)
    await page.waitForTimeout(1500)
  }
  expect(errors).toEqual([])
})

test('a typed quiz: answer, give up, six recommendations', async ({ page }) => {
  await setup(page)
  await page.goto('/quiz/jp-quiz')
  const input = page.locator('input').first()
  await input.pressSequentially('Tokio', { delay: 30 })   // typed like a person; Romanian site → Romanian names
  await expect(page.locator('body')).toContainText(/1\s*\/\s*20/)
  await page.getByRole('button', { name: /Renunță/ }).click()
  await page.getByRole('button', { name: /Apasă din nou/ }).click()
  await expect(page.locator('.trynext-card')).toHaveCount(6)
})

test('a country map quiz accepts alternate spellings', async ({ page }) => {
  await setup(page)
  await page.goto('/quiz/za-capitals')
  const input = page.locator('input').first()
  await input.click(); await input.press('Enter')
  // a right answer is accepted as soon as it's typed; the 9th ends the quiz
  for (const a of ['Bhisho', 'Bloemfontein', 'Johannesburg', 'Pietermaritzburg', 'Polokwane', 'Nelspruit', 'Mafikeng', 'Kimberley', 'Cape Town']) {
    await input.fill(a)
  }
  await expect(page.getByRole('button', { name: /Joacă din nou/ })).toBeVisible()
  await expect(page.locator('body')).toContainText(/9\s*\/\s*9/)
})

test('the countries page shows the progress map', async ({ page }) => {
  await setup(page)
  await page.goto('/countries')
  await expect(page.locator('.cpm-map')).toBeVisible()
  expect(await page.locator('.cpm-c.has-page').count()).toBeGreaterThanOrEqual(25)
})

test('guests with a few games are offered an account, "Later" hides it', async ({ page }) => {
  await setup(page, { results: finished(5) })
  await page.goto('/')
  await expect(page.locator('.acct-nudge')).toBeVisible()
  await page.locator('.acct-nudge-later').click()
  await expect(page.locator('.acct-nudge')).toHaveCount(0)
  await page.reload()
  await page.waitForTimeout(1500)
  await expect(page.locator('.acct-nudge')).toHaveCount(0)
})

test("Don't Say What I Say: a whole match between two players", async ({ browser, playwright }) => {
  test.setTimeout(150_000)          // every round has a 5-second reveal
  const realtime = createRealtime()
  // each player gets a browser of their own, like two real people: two pages in one headless
  // browser share a single software-GPU process and the second one freezes while starting WebGL
  const second = await playwright.chromium.launch()
  const player = async (name, url, br, { account } = {}) => {
    const ctx = await br.newContext()
    const page = await ctx.newPage()
    await setup(page, { realtime })
    if (account) await signInAs(page, name)
    else await page.addInitScript((n) => localStorage.setItem('duel-name', n), name)
    await page.goto(url)
    return page
  }
  // a guest can join rooms but not open one
  const G = await player('Ghost', '/quiz/duel', browser)
  await expect(G.getByRole('button', { name: 'Cameră cu prietenii' })).toHaveCount(0)
  await expect(G.locator('.duel-signin')).toBeVisible()
  await G.context().close()
  const A = await player('Alex', '/quiz/duel', browser, { account: true })
  await expect(A.locator('.duel-who')).toContainText('Alex')
  await A.getByRole('button', { name: 'Cameră cu prietenii' }).click()
  const code = (await A.locator('.duel-code').textContent()).trim()
  const B = await player('Maria', `/quiz/duel?room=${code}`, second)
  await expect(A.locator('.duel-players li')).toHaveCount(2, { timeout: 30_000 })
  await A.getByRole('button', { name: 'Începe meciul' }).click()

  const round = async (a, b) => {
    for (const [p, ans] of [[A, a], [B, b]]) {
      const input = p.locator('.duel-input input')
      await expect(input).toBeEnabled()
      await input.fill(ans); await input.press('Enter')
    }
    await expect(A.locator('.duel-answer').first()).toBeVisible()
  }
  await round('Franța', 'Franta')                                 // same answer: both lose a life
  await expect(A.locator('.duel-board')).toContainText('Același răspuns!')
  await round('Narnia', 'Italia')                                 // A: not in the category
  await round('Atlantida', 'Spania')                              // A is out
  await expect(B.locator('.duel-over h2')).toContainText('Ai câștigat')
  await expect(A.locator('.duel-over h2')).toContainText('Maria')
  await second.close()
})

test('World Conquest: a signed-in host, a guest joins with a name of their own', async ({ browser, playwright }) => {
  test.setTimeout(180_000)
  const realtime = createRealtime()
  const second = await playwright.chromium.launch()
  const player = async (url, br, { account, guest } = {}) => {
    const page = await (await br.newContext()).newPage()
    await setup(page, { realtime, lang: 'en' })
    if (account) await signInAs(page, account, 'en')
    if (account) await page.clock.install()             // the host's clock decides when the match ends
    if (guest) await page.addInitScript((n) => localStorage.setItem('duel-name', n), guest)
    await page.goto(url)
    return page
  }
  // a guest can't open a room
  const G = await player('/play/conquest', browser)
  await expect(G.getByText('Sign in to create a room')).toBeVisible()
  await G.context().close()

  const A = await player('/play/conquest', browser, { account: 'Alex' })
  await expect(A.locator('.cq-who').first()).toContainText('Alex')
  await A.getByRole('button', { name: 'Create a room' }).click()
  const code = (await A.locator('.cq-code').textContent({ timeout: 20_000 })).trim()
  const B = await player(`/play/conquest?room=${code}`, second, { guest: 'Maria' })
  await expect(A.locator('.cq-players li')).toHaveCount(2, { timeout: 30_000 })
  await expect(A.locator('.cq-players')).toContainText('Maria')
  await A.getByRole('button', { name: 'Start the conquest' }).click()
  const claim = async (p, c) => { const i = p.locator('.cq-form input'); await expect(i).toBeVisible(); await i.fill(c); await i.press('Enter') }
  await claim(A, 'Russia')
  await expect(B.locator('.cq-feed')).toContainText('Russia')
  await claim(B, 'Russia')                                   // already taken
  await expect(B.locator('.cq-msg')).toContainText('already belongs to Alex')
  await claim(B, 'Brazil')
  await expect(A.locator('.cq-board li').first()).toContainText('1')
  // the clock runs out: the winner is announced and the map can be shared as a picture
  await A.clock.fastForward('03:10')
  await expect(A.getByRole('heading', { name: 'You conquered the world!' })).toBeVisible({ timeout: 20_000 })
  await A.getByRole('button', { name: 'Share the map' }).click()
  await expect(A.locator('.shp-img')).toBeVisible()                        // the share panel, with the picture
  await expect(A.locator('.shp-app')).toHaveCount(5)
  const download = A.waitForEvent('download')
  await A.getByRole('button', { name: 'Download the image' }).click()
  expect((await download).suggestedFilename()).toBe('geofeverr-conquest.png')
  await A.keyboard.press('Escape')
  await expect(A.locator('.shp')).toHaveCount(0)
  await expect(B.getByRole('button', { name: 'Share the map' })).toBeVisible()
  await second.close()
})

test('The Bluffer: lies, a shared lie, votes and the score', async ({ browser, playwright }) => {
  test.setTimeout(150_000)
  const realtime = createRealtime(), party = createParty()
  const b2 = await playwright.chromium.launch(), b3 = await playwright.chromium.launch()
  const player = async (br, name, url, account) => {
    const page = await (await br.newContext()).newPage()
    await setup(page, { realtime, party, lang: 'en' })
    if (account) await signInAs(page, name, 'en')
    else await page.addInitScript((n) => localStorage.setItem('duel-name', n), name)
    await page.goto(url)
    return page
  }
  const A = await player(browser, 'Alex', '/quiz/bluff', true)
  await A.getByRole('button', { name: 'Create a room' }).click()
  const code = (await A.locator('.duel-code').textContent({ timeout: 20_000 })).trim()
  const B = await player(b2, 'Maria', `/quiz/bluff?room=${code}`)
  const C = await player(b3, 'Ioana', `/quiz/bluff?room=${code}`)
  await expect(A.locator('.duel-players li')).toHaveCount(3, { timeout: 30_000 })
  // the invite: a QR code with the room's link
  await A.getByRole('button', { name: 'Invite friends' }).click()
  await expect(A.locator('.shp-qr-code svg')).toBeVisible()
  await expect(A.locator('.shp-qr')).toContainText(code)
  await A.getByRole('button', { name: 'Close' }).click()
  await A.getByRole('button', { name: 'Start the match' }).click()
  const write = async (p, s) => { const i = p.locator('.duel-input input'); await expect(i).toBeVisible(); await i.fill(s); await i.press('Enter') }
  // (in the test server every number answer is 4242) C types the truth by luck: +500, and still owes a lie
  await write(C, '4 242')
  await expect(C.locator('.bluff-lucky')).toBeVisible()
  await write(A, '7771'); await write(B, '7772'); await write(C, '7772')   // B and C made up the same lie
  await expect(A.locator('.bluff-opt')).toHaveCount(3, { timeout: 15_000 })   // two lies and the truth
  await expect(A.locator('.bluff-opt.own')).toContainText('7771')            // your own lie can't be picked
  await A.locator('.bluff-opt', { hasText: '7772' }).click()                  // fooled by B and C
  await B.locator('.bluff-opt').filter({ hasNotText: '777' }).click()         // the truth
  await expect(C.locator('.bluff-opt').first()).toBeDisabled()                // C knows the truth: no vote
  await expect(A.locator('.bluff-reveal li')).toHaveCount(3, { timeout: 15_000 })
  await expect(A.locator('.bluff-reveal li.truth')).toContainText('the truth')
  await expect(A.locator('.bluff-board li').first()).toContainText('1500')    // B: truth 1000 + one fooled 500
  await expect(A.locator('.bluff-board li').nth(1)).toContainText('1000')     // C: lucky 500 + one fooled 500
  await expect(A.locator('.bluff-board li').last()).toContainText('Alex')
  await b2.close(); await b3.close()
})

test('The Spy: secret cards, clues in turn, the vote and the last guess', async ({ browser, playwright }) => {
  test.setTimeout(150_000)
  const realtime = createRealtime(), party = createParty()
  const b2 = await playwright.chromium.launch(), b3 = await playwright.chromium.launch()
  const player = async (br, name, url, account) => {
    const page = await (await br.newContext()).newPage()
    await setup(page, { realtime, party, lang: 'en' })
    if (account) await signInAs(page, name, 'en')
    else await page.addInitScript((n) => localStorage.setItem('duel-name', n), name)
    await page.goto(url)
    return page
  }
  const A = await player(browser, 'Alex', '/quiz/spy', true)
  await A.getByRole('button', { name: 'Create a room' }).click()
  const code = (await A.locator('.duel-code').textContent({ timeout: 20_000 })).trim()
  const P = { Alex: A, Maria: await player(b2, 'Maria', `/quiz/spy?room=${code}`), Ioana: await player(b3, 'Ioana', `/quiz/spy?room=${code}`) }
  await expect(A.locator('.duel-players li')).toHaveCount(3, { timeout: 30_000 })
  await A.getByLabel('Clues per player').selectOption('1')
  await A.getByRole('button', { name: 'Start the match' }).click()
  // everyone looks at their card: exactly one spy, the others see the country
  let spy = null, country = null
  for (const [n, p] of Object.entries(P)) {
    await p.locator('.spy-card').click()
    if (await p.locator('.spy-card.is-spy').count()) spy = n
    else country = (await p.locator('.spy-card b').textContent()).trim()
  }
  expect(spy).not.toBeNull()
  // clues, one player at a time
  const turnOf = async () => {
    for (let i = 0; i < 30; i++) { for (const [n, p] of Object.entries(P)) if (await p.locator('.duel-input input').count()) return n; await A.waitForTimeout(250) }
    return null
  }
  let checked = false
  for (let k = 0; k < 3; k++) {
    const who = await turnOf()
    const input = P[who].locator('.duel-input input')
    if (who !== spy && !checked) {                       // a clue that names the country is refused
      await input.fill(`it's ${country}`); await input.press('Enter')
      await expect(P[who].locator('.bluff-err')).toBeVisible()
      checked = true
    }
    await input.fill(`clue ${k}`); await input.press('Enter')
    // after the last clue the vote starts, and the clues move onto the voting buttons
    if (k < 2) await expect(A.locator('.spy-chip', { hasText: `clue ${k}` })).toBeVisible()
    else await expect(A.locator('.spy-vote')).toBeVisible()
  }
  // the agents find the spy; the spy's last guess is wrong
  for (const [n, p] of Object.entries(P)) await p.locator('.spy-vote .bluff-opt', { hasText: n === spy ? Object.keys(P).find(x => x !== n) : spy }).click()
  const guess = P[spy].locator('.duel-input input')
  await expect(guess).toBeVisible({ timeout: 15_000 })
  await guess.fill('Atlantis'); await guess.press('Enter')
  await expect(A.locator('.spy-outcome.agents-won')).toBeVisible({ timeout: 15_000 })
  await expect(A.locator('.bluff-board li').last()).toContainText(spy)   // every agent +2, the spy 0
  await b2.close(); await b3.close()
})
