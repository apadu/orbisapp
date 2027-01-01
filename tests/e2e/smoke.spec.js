import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { setup, createRealtime, createParty, finished } from './fakes.js'

// Tests with several players open their own windows; left open, their globes slow down every test after them
test.afterEach(async ({ browser }, info) => {
  if (info.status === 'passed') for (const c of browser.contexts()) await c.close()
})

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

// `from` taps an emoji: everyone sees it next to their name, in the list `row` matches
async function reacts(from, name, emoji, row, others) {
  await from.locator('.duel-reacts button', { hasText: emoji }).click()
  await Promise.all([from, ...others].map(p => expect(p.locator(row, { hasText: name }).locator('.duel-bubble')).toHaveText(emoji)))
}

test('home page loads without errors', async ({ page }) => {
  const errors = await setup(page)
  await page.goto('/')
  await expect(page.locator('h1').first()).toBeVisible()
  await expect(page.locator('.hn-board li')).toHaveCount(4)   // the multiplayer games
  await expect(page.locator('.hn-grid i')).toHaveCount(9)     // today's country grid
  await expect(page.locator('.hn-map path').first()).toBeVisible()   // the country of the day
  expect(errors).toEqual([])
})

test('the question on the homepage: a wrong guess, five countries, the stamp', async ({ page }) => {
  const errors = await setup(page)
  await page.goto('/')
  const input = page.locator('#home-answer')
  await input.fill('Narnia'); await input.press('Enter')
  await expect(page.locator('.hn-msg.bad')).toBeVisible()
  await input.fill('Fiji'); await input.press('Enter')               // never asked: how far and which way
  await expect(page.locator('.hn-msg.bad')).toContainText('km spre')
  for (let i = 1; i <= 5; i++) {
    await page.getByRole('button', { name: 'Nu știu, arată-mi' }).click()
    if (i < 5) await expect(page.locator('.hn-track li').nth(i)).toHaveClass('now')
  }
  await expect(page.locator('.hn-stamp-score')).toHaveText('0/5')
  await page.getByRole('button', { name: 'Încă cinci țări' }).click()
  await expect(input).toBeVisible()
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

test('a country page: map, legend, games and the visa they earn', async ({ page }) => {
  const errors = await setup(page)
  await page.goto('/countries/japan')
  await expect(page.locator('.ctry-area')).toHaveCount(47)
  await expect(page.locator('.ctry-legend div')).toHaveCount(9)       // eight facts and the neighbours
  await expect(page.locator('.ctry-visa .visa-t0')).toBeVisible()
  await page.locator('.ctry-games button').first().click()
  await expect(page).toHaveURL(/\/quiz\/jp-/)
  expect(errors).toEqual([])
})

test('Mystery Country: a guess, giving up, then practice', async ({ page }) => {
  const errors = await setup(page)
  await page.goto('/play/mystery')
  await expect(page.locator('.mys-how')).toBeVisible()
  await expect(page.locator('.stats-bar, .new-game-btn')).toHaveCount(0)   // no zeros, no "new game" before playing
  await page.locator('.giveup').click(); await page.locator('.giveup').click()
  await expect(page.locator('.mys-over strong')).not.toBeEmpty()
  await expect(page.locator('.country-input')).toHaveCount(0)
  await page.locator('.new-game-btn').click()
  await expect(page.locator('.country-input')).toBeVisible()
  await expect(page.locator('.mpt-btn.active')).toHaveText('Exersare')
  expect(errors).toEqual([])
})

test('the countries page shows the progress map', async ({ page }) => {
  await setup(page)
  await page.goto('/countries')
  await expect(page.locator('.cpm-map')).toBeVisible()
  expect(await page.locator('.cpm-c.has-page').count()).toBeGreaterThanOrEqual(25)
  // the index: every country with a page is listed once, under its continent; a link starts a game
  expect(await page.locator('.chub-row').count()).toBe(await page.locator('.cpm-c.has-page').count())
  await expect(page.locator('#chub-Asia .chub-row', { hasText: 'Japonia' })).toHaveCount(1)
  await page.locator('.chub-row', { hasText: 'Județele României' }).locator('.chub-game').first().click()
  await expect(page).toHaveURL(/\/quiz\/ro-/)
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
  await reacts(B, 'Maria', '🔥', '.duel-players li', [A])
  // the homepage finds which game a room code belongs to
  const C = await player('Ioana', '/', browser)
  await C.locator('#home-code').fill('ZZZZZ'); await C.locator('#home-code').press('Enter')
  await expect(C.locator('.hn-friends form p')).toContainText('Nu e nimeni')
  await C.locator('#home-code').fill(code); await C.locator('#home-code').press('Enter')
  await expect(C).toHaveURL(new RegExp(`/quiz/duel\\?room=${code}`))
  await expect(A.locator('.duel-players li')).toHaveCount(3, { timeout: 30_000 })
  await C.locator('.duel-room-head .duel-btn').last().click()        // leaves the room
  await expect(A.locator('.duel-players li')).toHaveCount(2, { timeout: 30_000 })
  await C.context().close()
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
  await expect(B.locator('.match-end h2')).toContainText('Ai câștigat')
  await expect(A.locator('.match-end h2')).toContainText('Maria')
  // what the match is remembered for, the same for both
  for (const p of [A, B]) {
    await expect(p.locator('.match-end .hn-stamp')).toContainText('Maria')
    await expect(p.locator('.match-moments')).toContainText('Alex, Maria au spus același lucru: Franța')
    await expect(p.locator('.match-moments')).toContainText('Alex a scris „Atlantida”')
  }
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
  // a reaction doesn't take the cursor out of the box
  await B.locator('.cq-form input').fill('Bra')
  await reacts(B, 'Maria', '😤', '.cq-board li', [A])
  await expect(B.locator('.cq-form input')).toBeFocused()
  await claim(B, 'Brazil')
  await expect(A.locator('.cq-board li').first()).toContainText('1')
  // the clock runs out: the winner is announced and the map can be shared as a picture
  await A.clock.fastForward('03:10')
  await expect(A.getByRole('heading', { name: 'You conquered the world!' })).toBeVisible({ timeout: 20_000 })
  await expect(A.locator('.match-moments div').first()).toContainText('Alex took Russia')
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
  await reacts(C, 'Ioana', '🤥', '.bluff-board li', [A, B])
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
  await reacts(P.Maria, 'Maria', '👀', '.bluff-board li', [A, P.Ioana])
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

test('the games page: find a quiz, switch a variant, start it', async ({ page }) => {
  await setup(page, { results: finished(4) })
  await page.goto('/quiz')
  await expect(page.locator('.qh-title')).toHaveText('Jocuri')
  await expect(page.locator('.qh-line')).toHaveCount(2)      // today's quiz + the last one played
  // a card with variants opens the variant picked
  const card = page.locator('.qh-variant', { hasText: 'Oceania' }).first()
  await card.getByRole('radio', { name: 'Asia' }).click()
  await expect(card.getByRole('radio', { name: 'Asia' })).toHaveAttribute('aria-checked', 'true')
  // no sideways scroll
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.locator('.qh-search input').fill('ciclul apei')
  await page.locator('.qh-tile').first().click()
  await expect(page.locator('.tq-title h2')).toBeVisible()
  await page.locator('.qr-start').click()
  await expect(page.locator('.qr-start')).toHaveCount(0)
})

test('quick games: a wrong call ends Higher or Lower, True or False moves on', async ({ page }) => {
  await setup(page)
  await page.goto('/quiz/higher-lower')
  await page.locator('.qr-start').click()
  for (let i = 0; i < 40 && !(await page.locator('.arc-over').count()); i++) {
    if (await page.locator('.hl-up').count()) await page.locator('.hl-up').click({ timeout: 1000 }).catch(() => {})
    await page.waitForTimeout(400)
  }
  await expect(page.locator('.arc-over .arc-primary')).toBeInViewport()
  await expect(page.locator('.hl-right.hl-bad .hl-value')).toBeVisible()     // the number is shown at the end
  await page.locator('.arc-over .arc-primary').click()
  await expect(page.locator('.hl-btn')).toHaveCount(2)

  await page.goto('/quiz/true-false')
  await page.locator('.qr-start').click()
  await page.locator('.tf-true').click()
  await expect(page.locator('.tf-last span')).toBeVisible()
})

test('a dropped dictionary download is retried, not shown half in English', async ({ page }) => {
  await setup(page)
  let dropped = 0
  await page.route(/\/assets\/ro-[^/]*\.js/, r => (dropped++ ? r.continue() : r.abort()))
  await page.goto('/quiz')
  await expect(page.locator('.qh-title')).toHaveText('Jocuri')
  expect(dropped).toBeGreaterThan(1)
})

test('the passport: a visa won, the tabs, and picking a country without one', async ({ page }) => {
  const won = ['ro-counties', 'ro-seats', 'ro-quiz'].map((mode, i) => ({ ...finished(1)[0], client_id: `v${i}`, mode, correct: 10, total: 10 }))
  await setup(page, { results: won })
  await page.goto('/profile')
  await page.locator('.pcover').click()                    // the cover, on the first visit
  await expect(page.locator('.pcover')).toHaveCount(0)
  await expect(page.locator('.visa')).toHaveCount(1)
  for (const [tab, what] of [['Ștampile', '.passport-slot'], ['Realizări', '.jr-entry'], ['Jocurile mele', '.pp-table-row']]) {
    await page.getByRole('tab', { name: tab }).click()
    await expect(page.locator(what).first()).toBeVisible()
  }
})

test('the passport without visas leads to the countries', async ({ page }) => {
  await setup(page)
  await page.addInitScript(() => localStorage.setItem('geofeverr-passport-opened', '1'))
  await page.goto('/profile')
  await page.locator('.visas-empty button').click()
  await expect(page).toHaveURL(/\/countries$/)
})

test('Neighbors: giving up shows the summary, names in the site language', async ({ page }) => {
  test.slow()                                              // the globe is slow without a graphics card
  await setup(page)
  await page.goto('/play/neighbor')
  const panel = page.locator('.panel-float')
  await expect(panel.locator('.neighbor-target-name')).toBeVisible({ timeout: 60_000 })
  // "Give up" asks for a second click within a few seconds, so try again if the page was too slow for it
  await expect(async () => {
    if (await panel.locator('.giveup').count()) await panel.locator('.giveup').click({ clickCount: 2, delay: 50, timeout: 10_000 })
    await expect(panel.locator('.gs-score')).toBeVisible({ timeout: 3000 })
  }).toPass({ timeout: 90_000 })
  await expect(panel.locator('.na-counter')).toBeHidden()   // the score is shown once
  const target = await panel.locator('.neighbor-target-name').textContent()
  await expect(panel.locator('.guess-name').last()).toHaveText(target)
})

test('the random button in the top bar opens a quiz, and another one from inside it', async ({ page }) => {
  await setup(page)
  await page.goto('/')
  await page.locator('.topbar-random').click()
  await expect(page).toHaveURL(/\/quiz\/[a-z0-9-]+$/)
  const first = page.url()
  await page.locator('.topbar-random').click()
  await expect(page).not.toHaveURL(first)
})

test('the globe from close up: the part in view is painted sharp, and only then', async ({ page }) => {
  test.slow()
  const errors = await setup(page)
  const tiles = []
  page.on('response', r => { if (r.url().includes('/data/globe/relief/')) tiles.push(r.status()) })
  await page.goto('/play/mountains')
  const zoom = page.locator('.globe-ctrl button')
  await expect(zoom.first()).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('canvas[data-sharp]')).toHaveCount(0)
  expect(tiles).toEqual([])                                   // nothing extra to download until someone zooms in
  for (let i = 0; i < 3; i++) { await zoom.first().click(); await page.waitForTimeout(600) }
  await expect(page.locator('canvas[data-sharp]')).toHaveCount(1, { timeout: 60_000 })
  await expect.poll(() => tiles.length, { timeout: 30_000 }).toBeGreaterThan(0)
  expect(tiles.every(s => s === 200)).toBe(true)
  await page.locator('.globe-ctrl button').nth(3).click()     // back out
  for (let i = 0; i < 3; i++) { await zoom.nth(1).click(); await page.waitForTimeout(600) }
  await expect(page.locator('canvas[data-sharp]')).toHaveCount(0, { timeout: 30_000 })
  expect(errors).toEqual([])
})

test('every game answers the same way: wrong shakes the box, right tints it green, buttons give when pressed', async ({ page }) => {
  const errors = await setup(page)
  // what ran on an element, by the frames it was given
  await page.addInitScript(() => {
    window.__fx = []
    const run = Element.prototype.animate
    Element.prototype.animate = function (frames, opts) { window.__fx.push({ el: this.id || this.className, frames: JSON.stringify(frames) }); return run.call(this, frames, opts) }
  })
  const fx = () => page.evaluate(() => window.__fx.splice(0))
  const shook = l => l.some(x => x.frames.includes('translateX')), green = l => l.some(x => x.frames.includes('46,125,87'))

  for (const [path, box] of [['/', '#home-answer'], ['/quiz/jp-quiz', '.tq-input'], ['/quiz/country-grid', '.tq-input']]) {
    await page.goto(path)
    const input = page.locator(box).first()
    await expect(input).toBeVisible()
    if (path.endsWith('grid')) await page.locator('.cg-cell').first().click()
    await fx()
    await input.fill('Narnia'); await input.press('Enter')
    let seen = []
    await expect.poll(async () => { seen.push(...await fx()); return shook(seen) }, { message: path }).toBe(true)
    expect(green(seen)).toBe(false)
  }
  await page.goto('/quiz/jp-quiz')
  await page.locator('.tq-input').first().pressSequentially('Tokio', { delay: 20 })
  let seen = []
  await expect.poll(async () => { seen.push(...await fx()); return green(seen) }).toBe(true)
  expect(shook(seen)).toBe(false)

  await page.goto('/')
  const btn = page.locator('.hn-btn-go').first(), scale = () => btn.evaluate(b => Number(getComputedStyle(b).scale))
  await btn.hover(); await page.mouse.down()
  await expect.poll(scale).toBeCloseTo(0.97, 2)
  await page.mouse.up()
  expect(errors).toEqual([])
})

test('a visa just won: the slip with the stamp opens the passport, where the visa is new once', async ({ page }) => {
  const errors = await setup(page)
  await page.addInitScript(() => localStorage.setItem('geofeverr-passport-opened', '1'))
  await page.goto('/quiz/za-capitals')
  const input = page.locator('input').first()
  await input.click(); await input.press('Enter')
  for (const a of ['Bhisho', 'Bloemfontein', 'Johannesburg', 'Pietermaritzburg', 'Polokwane', 'Nelspruit', 'Mafikeng', 'Kimberley', 'Cape Town']) await input.fill(a)
  const toast = page.locator('.stamp-toast')
  await expect(toast).toContainText('Viză nouă în pașaport!')
  await expect(toast).toContainText('Africa de Sud · Turist')
  await toast.locator('.stamp-toast-open').click()
  await expect(toast).toHaveCount(0)
  await expect(page).toHaveURL(/profile/)
  await expect(page.locator('.visa.fresh')).toHaveCount(1)
  await page.waitForTimeout(1500)
  await page.reload()
  await expect(page.locator('.visa')).toHaveCount(1)
  await expect(page.locator('.visa.fresh')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('match moments: what each game remembers, and nothing from a broken log', async () => {
  const m = await import('../../src/utils/moments.js')
  const got = (() => {
    const players = { a: { name: 'Ana' }, b: { name: 'Bo' }, c: { name: 'Cleo' } }, same = x => x
    const line = l => l.map(x => x.text)
    const lie = (text, authors, voters) => ({ text, authors, voters })
    return {
      bluff: line(m.bluffMoments({ players, log: [
        { lies: [lie('Pluto', ['a'], ['b', 'c'])], found: [] }, { lies: [lie('42', ['a', 'c'], ['b'])], found: ['c'] }, { lies: [], found: ['c'] }] })),
      spy: line(m.spyMoments({ players, log: [
        { spy: 'a', outcome: 'escaped', country: 'Italy', votes: { b: 'c', c: 'b', a: 'c' } }, { spy: 'b', outcome: 'guessed', country: 'Chad', votes: { a: 'b', c: 'a' } }] }, same)),
      conquest: line(m.conquestMoments({ players, claims: { Malta: 'a', Chad: 'b', Peru: 'b', Cuba: 'b', Mali: 'b' } }, same, { Malta: 1, Chad: 9, Peru: 10, Cuba: 3, Mali: 8 })),
      broken: [null, 7, [null], [{ lies: 'x', found: { a: 1 } }], [{ spy: 'nobody', votes: 3 }], [{ a: null }]].flatMap(log => [
        m.bluffMoments({ players, log }), m.spyMoments({ players, log }, same), m.duelMoments({ players, log }, same)]).flat(),
    }
  })()
  expect(got.bluff).toEqual(['“Pluto”, by Ana. Victims: Bo, Cleo', 'Bo fell for 2 lies', 'Cleo found the truth 2 times'])
  expect(got.spy).toEqual(['Ana was the spy and nobody could prove it', 'Cleo got 2 votes without being the spy', 'Bo was found out, but worked out the country: Chad'])
  expect(got.conquest).toEqual(['Bo took Peru', 'Bo took 4 countries in a row', 'Ana took Malta'])
  expect(got.broken).toEqual([])
})

test('class mode: a teacher asks, pupils answer by first name only, and nobody else sees who said what', async ({ browser }) => {
  test.setTimeout(120_000)
  const attach = createRealtime()
  const open = async ({ lang = 'ro', account, url = '/class', size } = {}) => {
    const page = await (await browser.newContext(size ? { viewport: size } : {})).newPage()
    const got = []                                          // everything this browser received from the server
    const errors = await setup(page, { lang, realtime: ws => { const send = ws.send.bind(ws); ws.send = m => { got.push(m.toString()); send(m) }; attach(ws) } })
    if (account) await signInAs(page, account, lang)
    await page.goto(url)
    return Object.assign(page, { got, errors })
  }
  const G = await open()                                    // without an account: can join, can't open one
  await expect(G.getByRole('button', { name: 'Deschide o clasă' })).toHaveCount(0)

  const T = await open({ account: 'Profa' })
  await T.getByRole('button', { name: 'Deschide o clasă' }).click()
  const code = (await T.locator('.cls-code').textContent()).trim()
  await expect(T.locator('.cls-qr svg')).toBeVisible()
  const join = async (p, name) => { await p.locator('.cls-codein').fill(code); await p.getByLabel('Prenumele tău').fill(name); await p.getByRole('button', { name: 'Intră', exact: true }).click() }
  await join(G, 'Ana')
  await expect(G.getByRole('heading', { name: 'Ai intrat, Ana' })).toBeVisible()
  const B = await open({ url: `/class?room=${code}`, size: { width: 390, height: 780 } })
  await B.getByLabel('Prenumele tău').fill('Ana'); await B.getByRole('button', { name: 'Intră', exact: true }).click()
  const C = await open({ url: `/class?room=${code}`, lang: 'en' })
  await C.getByLabel('Your first name').fill('Zoe'); await C.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(T.locator('.cls-who li')).toHaveText([/^Ana✕/, /^Ana 2✕/, /^Zoe✕/])

  // the counties of Romania, five questions, no clock
  await T.getByLabel('Despre').selectOption('sub'); await T.getByLabel('Care hartă').selectOption('ro-counties')
  await T.getByLabel('Întrebări').selectOption('5'); await T.getByLabel('Timp la fiecare').selectOption('0')
  await T.getByRole('button', { name: 'Începe' }).click()
  const say = async (p, a) => { await p.locator('.cls-form input').fill(a); await p.locator('.cls-form input').press('Enter') }
  const keys = () => T.evaluate(() => JSON.parse(sessionStorage.getItem('class-questions')).map(q => q.key))
  const NAMES = { ...Object.fromEntries([...readFileSync(new URL('../../src/data/countryMaps/romania.js', import.meta.url), 'utf8').matchAll(/id: '(RO-\w+)',\s+name: '([^']+)'/g)].map(m => [m[1], m[2]])) }
  const right = (await keys()).map(k => NAMES[k]), wrong = right.map(r => (r === 'Cluj' ? 'Alba' : 'Cluj'))
  await expect(B.locator('.cls-map .it')).toHaveCount(1)
  await say(G, 'Narnia')
  await expect(G.locator('.cls-msg')).toContainText('Nu recunosc numele')
  await say(G, wrong[0]); await expect(G.locator('.cls-msg')).toHaveText(`Trimis: ${wrong[0]}`)
  await expect(T.locator('.cls-count')).toContainText('1 din 3')
  await say(G, right[0]); await expect(G.locator('.cls-msg')).toHaveText(`Trimis: ${right[0]}`)       // changed their mind
  await say(B, wrong[0])
  // a pupil's reload and the teacher's reload: nothing is lost
  await B.reload()
  await T.reload()
  await expect(T.locator('.cls-count')).toContainText('2 din 3')
  await expect(C.locator('.cls-form input')).toBeVisible()
  await say(C, right[0])                                    // everyone has answered: the answer shows by itself
  await expect(T.locator('.cls-right')).toHaveText(right[0])
  await expect(T.locator('.cls-answer')).toContainText('Au răspuns corect: 2 din 3')
  await expect(T.locator('.cls-answer')).toContainText(`Confundat cu: ${wrong[0]}`)
  await expect(G.locator('.cls-right')).toHaveText('Corect!')
  await T.getByRole('button', { name: 'Următoarea întrebare' }).click()
  await say(G, right[1]); await T.getByRole('button', { name: 'Arată răspunsul' }).click()
  await expect(C.locator('.cls-right')).toHaveText('No answer')
  await T.getByRole('button', { name: 'Oprește aici' }).click()

  // the end: the class's result for all, each pupil's own, names only when asked for
  await expect(T.locator('.cls-over h2')).toHaveText('50% corect, toată clasa')
  await expect(T.locator('.cls-over')).not.toContainText('Zoe')
  await T.getByRole('button', { name: 'Rezultatele fiecărui elev' }).click()
  await expect(T.locator('.cls-table tbody tr').first()).toHaveText('Ana2✓✓')
  await expect(G.locator('.cls-note h2')).toHaveText('Corecte: 2 din 2')
  await expect(C.locator('.cls-note h2')).toHaveText('1 right out of 2')
  // no pupil's browser was ever sent another pupil's name or answer
  const sentTo = (p) => p.got.join('\n')
  expect(sentTo(T)).toContain('Zoe')
  for (const p of [G, B]) expect(sentTo(p)).not.toContain('Zoe')
  expect(sentTo(C)).not.toContain('Ana')

  await T.getByRole('button', { name: 'Închide clasa' }).click(); await T.getByRole('button', { name: 'Închide', exact: true }).click()
  await expect(G.locator('.cls-note')).toContainText('Clasa s-a încheiat')
  for (const p of [T, G]) expect(await p.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('class-')))).toEqual([])
  for (const p of [T, G]) expect(await p.evaluate(() => JSON.stringify(localStorage))).not.toContain('Ana')
  for (const p of [T, G, B, C]) expect(p.errors).toEqual([])
})

test("class mode: a teacher's own quiz, kept in the account, its answers out of the pupils' sight", async ({ browser }) => {
  test.setTimeout(90_000)
  const attach = createRealtime(), saved = new Map()
  let down = true                                           // at first the table isn't there (the SQL hasn't been run)
  const table = async (route) => {
    const r = route.request()
    if (down) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST205', message: 'no table' }) })
    if (r.method() === 'POST') { for (const q of [r.postDataJSON()].flat()) saved.set(q.id, q); return route.fulfill({ status: 201, body: '' }) }
    if (r.method() === 'DELETE') { saved.delete(new URL(r.url()).searchParams.get('id').slice(3)); return route.fulfill({ status: 204, body: '' }) }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([...saved.values()]) })
  }
  const open = async (url, account) => {
    const page = await (await browser.newContext()).newPage(), got = []
    const errors = await setup(page, { realtime: ws => { const send = ws.send.bind(ws); ws.send = m => { got.push(m.toString()); send(m) }; attach(ws) } })
    if (account) { await signInAs(page, account); await page.route('**/rest/v1/class_quizzes**', table); await page.route('**/auth/v1/user**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u-host', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', user_metadata: { username: account }, app_metadata: {} }) })) }
    await page.goto(url)
    return Object.assign(page, { got, errors })
  }
  const T = await open('/class', 'Profa')
  await T.getByRole('button', { name: 'Quizurile mele' }).click()
  await T.getByRole('button', { name: 'Scrie un quiz' }).click()
  await T.getByRole('button', { name: 'Salvează quizul' }).click()
  await expect(T.locator('.cls-edit')).toContainText('Dă-i un nume.')
  await T.getByLabel('Numele quizului').fill('Dunărea')
  const row = (i) => T.locator('.cls-rows li').nth(i)
  await row(0).getByLabel('Întrebare', { exact: true }).fill('Ce fluviu trece prin Viena?')
  await row(0).getByLabel('Răspuns corect').fill('Dunărea; fluviul Dunărea')
  await row(0).getByLabel('Imagine').selectOption('map')
  await row(0).locator('[list=cls-countries]').fill('Narnia')
  await T.getByRole('button', { name: 'Salvează quizul' }).click()
  await expect(row(0)).toContainText('Alege o țară din listă.')
  await row(0).locator('[list=cls-countries]').fill('Austria')
  await T.getByRole('button', { name: 'Lipește o listă' }).click()
  await T.locator('.cls-paste textarea').fill('Câți km are, cu aproximație? = 2850\nÎn ce mare se varsă?\tMarea Neagră\nfără răspuns')
  await T.getByRole('button', { name: 'Adaugă-le: 2' }).click()
  await T.getByRole('button', { name: 'Adaugă o întrebare' }).click()
  await row(3).getByLabel('Tip').selectOption('capital'); await row(3).locator('[list=cls-countries]').fill('Ungaria')
  await T.getByRole('button', { name: 'Salvează quizul' }).click()
  await expect(T.locator('.cls-mine li')).toContainText(['Dunărea'])
  await expect(T.locator('.cls-mine')).toContainText('doar în acest browser')
  // the account works again: the quiz moves into it
  down = false
  await T.reload()
  await expect.poll(() => saved.size).toBe(1)
  expect([...saved.values()][0].questions.map(q => q.kind)).toEqual(['text', 'text', 'text', 'capital'])
  await expect.poll(() => T.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('class-quizzes')))).toEqual([])

  await T.getByRole('button', { name: 'Deschide o clasă' }).click()
  const code = (await T.locator('.cls-code').textContent()).trim()
  const P = []
  for (const n of ['Ana', 'Mihai']) { const p = await open(`/class?room=${code}`); await p.getByLabel('Prenumele tău').fill(n); await p.getByRole('button', { name: 'Intră', exact: true }).click(); P.push(p) }
  await expect(T.locator('.cls-who li')).toHaveCount(2)
  await T.getByLabel('Despre').selectOption('own')
  await expect(T.getByLabel('Care quiz')).toContainText('Dunărea (4)')
  await T.getByRole('button', { name: 'Începe' }).click()
  const say = async (p, a) => { await p.locator('.cls-form input').fill(a); await p.locator('.cls-form input').press('Enter'); await expect(p.locator('.cls-msg')).toContainText('Trimis') }
  await expect(P[0].locator('.cls-q h2')).toHaveText('Ce fluviu trece prin Viena?')
  await expect(P[0].locator('.cls-map .it')).toHaveCount(1)
  await say(P[0], 'dunarea'); expect(P[1].got.join('\n')).not.toContain('Dunărea')
  await say(P[1], 'Danubiu')
  await expect(T.locator('.cls-answer')).toContainText('Au răspuns corect: 1 din 2')
  await expect(P[1].locator('.cls-right')).toHaveText('Nu de data asta')
  await expect(T.locator('.cls-answer')).not.toContainText('Danubiu')          // anything can be written: not on the projector by itself
  await T.getByRole('button', { name: 'Vezi celelalte răspunsuri: 1' }).click()
  await T.getByRole('button', { name: 'Consideră-l corect' }).click()          // the teacher lets it pass
  await expect(T.locator('.cls-answer')).toContainText('Au răspuns corect: 2 din 2')
  await expect(P[1].locator('.cls-right')).toHaveText('Corect!')
  await T.getByRole('button', { name: 'Următoarea întrebare' }).click()
  await say(P[0], '2.850'); await say(P[1], '28,50')
  await expect(T.locator('.cls-answer')).toContainText('Au răspuns corect: 1 din 2')
  await T.getByRole('button', { name: 'Oprește aici' }).click()
  await expect(P[1].locator('.cls-note h2')).toHaveText('Corecte: 1 din 2')
  await T.getByRole('button', { name: 'Alte întrebări' }).click()
  await T.getByRole('button', { name: 'Scrie sau modifică' }).click()          // the class stays open meanwhile
  await T.getByRole('button', { name: 'Șterge' }).click(); await T.locator('.cls-sure button').first().click()
  await expect.poll(() => saved.size).toBe(0)
  for (const p of [T, ...P]) expect(p.errors).toEqual([])
})

test('class mode: a quiz sent to a colleague by link, who keeps a copy; then the link is turned off', async ({ browser }) => {
  test.slow()
  const QUIZ = { id: '5f0c6c1e-8a59-4f0e-9a53-0d3b78b6ed00', title: 'Râuri', questions: [{ kind: 'text', text: 'Ce fluviu trece prin Viena?', answers: ['Dunărea'] }, { kind: 'capital', key: 'Hungary' }] }
  const rows = new Map([[QUIZ.id, { ...QUIZ, user: 'u1', shared: false }]])
  const open = async (url, uid) => {
    const page = await (await browser.newContext()).newPage()
    const errors = await setup(page)
    const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (uid) {
      await signInAs(page, uid)
      await page.route('**/auth/v1/user**', r => json(r, { id: uid, aud: 'authenticated', role: 'authenticated', email: 'x@example.com', user_metadata: { username: uid }, app_metadata: {} }))
      await page.addInitScript(u => { for (const k of Object.keys(localStorage)) if (k.endsWith('-auth-token')) localStorage.setItem(k, localStorage.getItem(k).replace('u-host', u)) }, uid)
    }
    await page.route('**/rest/v1/class_quizzes**', r => {
      const q = r.request(), id = new URL(q.url()).searchParams.get('id')?.slice(3)
      if (q.method() === 'POST') { const b = [q.postDataJSON()].flat()[0]; rows.set(b.id, { shared: false, ...rows.get(b.id), ...b, user: uid }); return r.fulfill({ status: 201, body: '' }) }
      if (q.method() === 'PATCH') { const row = rows.get(id); if (row?.user !== uid) return json(r, []); Object.assign(row, q.postDataJSON()); return json(r, [{ id }]) }
      return json(r, [...rows.values()].filter(x => x.user === uid))
    })
    await page.route('**/rest/v1/rpc/shared_class_quiz', r => { const x = rows.get(r.request().postDataJSON().p_id); return json(r, x?.shared ? [{ title: x.title, questions: x.questions }] : []) })
    await page.goto(url)
    return Object.assign(page, { errors })
  }
  const A = await open('/class', 'u1')
  await A.getByRole('button', { name: 'Quizurile mele' }).click()
  await A.getByRole('button', { name: 'Trimite unui coleg' }).click()
  const link = await A.getByLabel('Linkul').inputValue()
  expect(link).toMatch(/\/class\?quiz=5f0c6c1e/)
  await A.getByRole('button', { name: 'Trimite linkul' }).click()
  await expect(A.locator('.shp')).toBeVisible()
  await A.keyboard.press('Escape')

  const G = await open(link)                                // no account: nothing of the quiz is shown
  await expect(G.locator('.cls-note')).toContainText('Un coleg ți-a trimis un quiz')
  await expect(G.locator('.cls')).not.toContainText('Viena')
  const B = await open(link, 'u2')
  await expect(B.locator('.cls-peek li')).toHaveText(['Ce fluviu trece prin Viena? — Dunărea', /Ungaria.* — Budapesta/])
  await B.getByRole('button', { name: 'Păstrează o copie' }).click()
  await expect(B.locator('.cls-mine li')).toContainText(['Râuri'])
  await expect(B).toHaveURL(/\/class$/)
  expect([...rows.values()].map(r => [r.user, r.title, r.shared])).toEqual([['u1', 'Râuri', true], ['u2', 'Râuri', false]])

  await A.getByRole('button', { name: 'Oprește linkul' }).click()
  await expect(A.getByLabel('Linkul')).toHaveCount(0)
  const C = await open(link, 'u3')
  await expect(C.locator('.cls-note')).toContainText('Linkul nu mai merge')
  for (const p of [A, B, C, G]) expect(p.errors).toEqual([])
})
