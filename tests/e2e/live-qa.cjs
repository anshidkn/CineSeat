// Run with npm test --prefix tests/e2e after npm ci --prefix tests/e2e.
// Requires the isolated cineseat-qa Compose stack on 127.0.0.1:5184 and Docker.
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { chromium } = require('playwright-core')

const origin = process.env.CINESEAT_QA_URL || 'http://127.0.0.1:5184'
const edge = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const docker = process.env.DOCKER_PATH || 'docker'
if (origin !== 'http://127.0.0.1:5184') {
  throw new Error('Live QA writes are restricted to the dedicated 127.0.0.1:5184 stack')
}
const phone = '9876543210'
let passed = 0

async function api(path, options = {}) {
  const response = await fetch(`${origin}/api${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
  })
  return { status: response.status, body: await response.json() }
}

function post(body) {
  return { method: 'POST', body: JSON.stringify(body) }
}

async function step(label, fn) {
  await fn()
  passed++
  console.log(`PASS ${passed}: ${label}`)
}

function istFutureInput(hours) {
  return new Date(Date.now() + (hours * 60 + 330) * 60_000).toISOString().slice(0, 16)
}

async function main() {
  const browser = await chromium.launch({ executablePath: edge, headless: true })
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await desktop.newPage()
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  let show, reference, selected
  try {
    await step('live default API and seeded catalogue', async () => {
      const health = await api('/health/')
      const theatres = await api('/theatres/')
      assert.equal(health.status, 200)
      assert.equal(health.body.database, 'ok')
      assert.equal(theatres.body.theatres.length, 2)
      await page.goto(origin)
      await page.getByRole('heading', { name: 'Theatres', exact: true }).waitFor()
      await page.getByRole('link', { name: 'View shows at Lotus Cinema' }).waitFor()
      assert.equal(await page.getByRole('link', { name: /View shows at/ }).count(), 2)
    })

    await step('home Operator link navigates and creates a show without login', async () => {
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Operator' }).click()
      await page.waitForURL('**/admin')
      await page.getByRole('heading', { name: 'Upcoming shows' }).waitFor()
      const title = `QA Live ${Date.now()}`
      const existing = (await api('/operator/shows/')).body.shows
      let start = istFutureInput(2)
      while (existing.some(item => item.theatre_name === 'Lotus Cinema' &&
        new Date(item.starts_at).getTime() === new Date(`${start}:00+05:30`).getTime())) {
        start = new Date(new Date(`${start}:00+05:30`).getTime() + (1 + 330) * 60_000).toISOString().slice(0, 16)
      }
      await page.getByLabel('Movie title').fill(title)
      await page.getByLabel('Starts at (IST)').fill(start)
      await page.getByRole('button', { name: 'Create show' }).click()
      await page.getByText('Show created', { exact: true }).waitFor()
      const shows = await api('/operator/shows/')
      show = shows.body.shows.find(item => item.movie_title === title)
      assert.ok(show?.id)
      assert.equal(show.theatre_name, 'Lotus Cinema')
    })

    await step('customer selects theatre, show, two seats and sees live countdown', async () => {
      await page.getByRole('link', { name: 'Customer site' }).click()
      await page.getByRole('link', { name: 'View shows at Lotus Cinema' }).click()
      await page.getByRole('link', { name: `Choose seats for ${show.movie_title}` }).click()
      const map = await api(`/shows/${show.id}/seats/`)
      assert.equal(map.status, 200)
      selected = map.body.seats.filter(item => item.status === 'available').slice(0, 2)
      assert.equal(selected.length, 2)
      for (const seat of selected) {
        await page.getByRole('button', { name: `Seat ${seat.label}, available` }).click()
      }
      await page.getByRole('button', { name: 'Hold 2 seats for 5 minutes' }).click()
      await page.waitForURL('**/bookings/*')
      reference = page.url().split('/').pop()
      await page.getByRole('timer').waitFor()
      assert.match(await page.getByRole('timer').innerText(), /^(5:00|4:[0-5][0-9])$/)
      const booking = await api(`/bookings/${reference}/`)
      assert.equal(booking.body.status, 'held')
      assert.deepEqual(booking.body.seats.map(item => item.id).sort(), selected.map(item => item.id).sort())
    })

    await step('confirm, find by phone, and cancel the whole booking', async () => {
      await page.getByLabel('Full name').fill('QA Customer')
      await page.getByLabel('Phone number', { exact: true }).fill(phone)
      await page.getByRole('button', { name: 'Review and confirm' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm booking' }).click()
      await page.locator('#confirmed-heading').waitFor()
      assert.equal((await api(`/bookings/${reference}/`)).body.status, 'confirmed')
      await page.getByRole('link', { name: 'Look up this booking' }).click()
      await page.getByLabel('Phone number', { exact: true }).fill(phone)
      await page.getByRole('button', { name: 'Find bookings' }).click()
      await page.getByRole('link', { name: `View booking ${reference}` }).click()
      await page.getByLabel('Phone number on the booking').fill(phone)
      await page.getByRole('button', { name: 'Cancel booking' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel booking' }).click()
      await page.getByRole('heading', { name: 'This booking is cancelled' }).waitFor()
      assert.equal((await api(`/bookings/${reference}/`)).body.status, 'cancelled')
      const map = await api(`/shows/${show.id}/seats/`)
      for (const seat of selected) assert.equal(map.body.seats.find(item => item.id === seat.id).status, 'available')
    })

    await step('customer network error has a working Retry action', async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
      let blocked = 0
      const failTheatres = route => { blocked++; return route.abort('failed') }
      await context.route('**/api/theatres/', failTheatres)
      const retryPage = await context.newPage()
      await retryPage.goto(origin)
      await retryPage.getByRole('alert').getByText('Could not load theatres').waitFor()
      await context.unroute('**/api/theatres/', failTheatres)
      await retryPage.getByRole('button', { name: 'Try again' }).click()
      await retryPage.getByRole('link', { name: 'View shows at Lotus Cinema' }).waitFor()
      assert.ok(blocked >= 1)
      await context.close()
    })

    await step('two simultaneous live API holds cannot share an overlapping seat', async () => {
      const seatId = selected[0].id
      const calls = await Promise.all([0, 1].map(() =>
        api(`/shows/${show.id}/holds/`, post({ seat_ids: [seatId], request_id: crypto.randomUUID() }))
      ))
      assert.deepEqual(calls.map(item => item.status).sort(), [201, 409])
      assert.equal(calls.find(item => item.status === 409).body.code, 'seats_unavailable')
      const winner = calls.find(item => item.status === 201).body
      assert.equal((await api(`/shows/${show.id}/seats/`)).body.seats.find(item => item.id === seatId).status, 'held')
      assert.equal((await api(`/bookings/${winner.reference}/cancel/`, post({}))).body.status, 'cancelled')
    })

    await step('server-expired hold rejects confirmation and releases its seat', async () => {
      const seatId = selected[1].id
      const held = await api(`/shows/${show.id}/holds/`, post({ seat_ids: [seatId], request_id: crypto.randomUUID() }))
      assert.equal(held.status, 201)
      const expiringReference = held.body.reference
      assert.match(expiringReference, /^[0-9a-f-]{36}$/)
      const sql = `UPDATE bookings_booking SET expires_at = now() - interval '1 second' WHERE reference = '${expiringReference}' AND status = 'held' RETURNING reference;`
      const output = execFileSync(docker, ['compose', '-p', 'cineseat-qa', 'exec', '-T', 'db', 'psql', '-U', 'cineseat', '-d', 'cineseat', '-c', sql], { encoding: 'utf8' })
      assert.ok(output.includes(expiringReference), output)
      assert.equal((await api(`/bookings/${expiringReference}/`)).body.status, 'expired')
      const confirm = await api(`/bookings/${expiringReference}/confirm/`, post({ name: 'QA Customer', phone }))
      assert.equal(confirm.status, 410)
      assert.equal((await api(`/shows/${show.id}/seats/`)).body.seats.find(item => item.id === seatId).status, 'available')
      await page.goto(`${origin}/bookings/${expiringReference}`)
      await page.getByRole('heading', { name: 'Your seats were released' }).waitFor()
    })

    await step('narrow screen keeps navigation and seat selection accessible', async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
      const mobile = await context.newPage()
      await mobile.goto(origin)
      await mobile.getByRole('link', { name: 'View shows at Lotus Cinema' }).click()
      await mobile.getByRole('link', { name: `Choose seats for ${show.movie_title}` }).click()
      await mobile.getByRole('button', { name: `Seat ${selected[0].label}, available` }).waitFor()
      assert.equal(await mobile.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Operator' }).isVisible(), true)
      assert.equal(await mobile.getByRole('button', { name: 'Select seats to continue' }).isVisible(), true)
      const width = await mobile.evaluate(() => ({ doc: document.documentElement.scrollWidth, viewport: window.innerWidth }))
      assert.ok(width.doc <= width.viewport + 1, JSON.stringify(width))
      await context.close()
    })

    assert.deepEqual(pageErrors, [])
    console.log(`PASS ${passed} live QA scenarios; no uncaught desktop page errors`)
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
