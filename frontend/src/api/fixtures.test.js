import { beforeEach, describe, expect, it } from 'vitest'

import { parseInstant } from '../lib/time.js'
import { DEMO_PHONE, createFixtureApi, makeDefaultSeed } from './fixtures.js'

const BASE = Date.UTC(2026, 11, 6, 10, 0, 0) // 3:30 pm IST
const MINUTE = 60_000
const HOUR = 60 * MINUTE

function at(offsetMs) {
  return new Date(BASE + offsetMs).toISOString()
}

function makeSeed() {
  return {
    theatres: [
      { id: 1, slug: 'grand', name: 'Grand Cinema', layout: { rows: 3, columns: 4 } },
      { id: 2, slug: 'riverside', name: 'Riverside', layout: { rows: 2, columns: 3 } },
    ],
    shows: [
      { id: 11, theatre_id: 1, movie_title: 'Film A', starts_at: at(2 * HOUR) },
      { id: 12, theatre_id: 1, movie_title: 'Film B', starts_at: at(4 * HOUR) },
      { id: 13, theatre_id: 2, movie_title: 'Film C', starts_at: at(1 * HOUR) },
    ],
    bookings: [],
  }
}

let clock
let api

function makeApi(overrides = {}) {
  return createFixtureApi({ now: () => clock, seed: makeSeed(), ...overrides })
}

beforeEach(() => {
  clock = BASE
  api = makeApi()
})

describe('fixture catalogue', () => {
  it('lists theatres with public fields only', async () => {
    const theatres = await api.listTheatres()
    expect(theatres).toEqual([
      { id: 1, slug: 'grand', name: 'Grand Cinema', image_url: null },
      { id: 2, slug: 'riverside', name: 'Riverside', image_url: null },
    ])
    expect(theatres[0]).not.toHaveProperty('layout')
  })

  it('lists a theatre’s shows in start order with the show summary shape', async () => {
    const shows = await api.listShows(1)
    expect(shows.map((show) => show.movie_title)).toEqual(['Film A', 'Film B'])
    expect(shows[0]).toEqual({
      id: 11,
      theatre_id: 1,
      theatre_name: 'Grand Cinema',
      movie_title: 'Film A',
      movie_id: 1,
      poster_url: null,
      banner_url: null,
      theatre_image_url: null,
      starts_at: at(2 * HOUR),
      is_bookable: true,
    })
    expect(shows[1].movie_id).toBe(2)
  })

  it('404s an unknown theatre or show', async () => {
    await expect(api.listShows(999)).rejects.toMatchObject({
      status: 404,
      code: 'theatre_not_found',
    })
    await expect(api.getShow(999)).rejects.toMatchObject({ status: 404 })
  })

  it('returns a seat map with offset timestamps and mapped statuses', async () => {
    const map = await api.getSeatMap(11)
    expect(map.show_id).toBe(11)
    expect(map.is_bookable).toBe(true)
    expect(map.server_time).toMatch(/\+05:30$/)
    expect(map.seats).toHaveLength(12)
    expect(map.seats[0]).toMatchObject({ id: 11001, label: 'A1', row: 1, column: 1, status: 'available' })
  })

  it('builds the demo seed with two theatres, inventory, and a lookup history', async () => {
    const seeded = createFixtureApi({ now: () => BASE, seed: makeDefaultSeed(BASE) })
    const theatres = await seeded.listTheatres()
    expect(theatres).toHaveLength(2)
    const shows = await seeded.listShows(1)
    expect(shows).toHaveLength(3)

    const map = await seeded.getSeatMap(101)
    const byLabel = Object.fromEntries(map.seats.map((seat) => [seat.label, seat.status]))
    expect(byLabel.E5).toBe('booked')
    expect(byLabel.E6).toBe('booked')

    const history = await seeded.lookupBookings(DEMO_PHONE)
    expect(history.map((booking) => booking.reference)).toEqual(['CS-DEMO1', 'CS-DEMO2'])
    expect(history[0].status).toBe('confirmed')
    expect(history[1].status).toBe('cancelled')
  })
})

describe('holds', () => {
  it('creates a five-minute hold with the booking shape', async () => {
    const held = await api.createHold(11, { seatIds: [11002, 11001], requestId: 'req-1' })

    expect(held.status).toBe('held')
    expect(held.reference).toMatch(/^CS-/)
    expect(held.seats).toEqual([
      { id: 11001, label: 'A1' },
      { id: 11002, label: 'A2' },
    ])
    expect(held.confirmed_at).toBeNull()
    expect(held.cancelled_at).toBeNull()
    expect(held).not.toHaveProperty('phone')
    expect(held).not.toHaveProperty('name')
    expect(parseInstant(held.expires_at) - parseInstant(held.server_time)).toBe(5 * MINUTE)

    const map = await api.getSeatMap(11)
    const statuses = Object.fromEntries(map.seats.map((seat) => [seat.id, seat.status]))
    expect(statuses[11001]).toBe('held')
    expect(statuses[11002]).toBe('held')
  })

  it('replays the same request key for the same seat set', async () => {
    const first = await api.createHold(11, { seatIds: [11001, 11002], requestId: 'same-key' })
    const second = await api.createHold(11, { seatIds: [11002, 11001], requestId: 'same-key' })
    expect(second.reference).toBe(first.reference)
  })

  it('rejects the same request key for a different set', async () => {
    await api.createHold(11, { seatIds: [11001], requestId: 'same-key' })
    await expect(
      api.createHold(11, { seatIds: [11002], requestId: 'same-key' }),
    ).rejects.toMatchObject({ status: 409, code: 'request_key_conflict' })
  })

  it('rejects missing keys, empty sets, duplicates, and over-limit sets', async () => {
    await expect(api.createHold(11, { seatIds: [11001] })).rejects.toMatchObject({
      status: 400,
      code: 'invalid_request',
    })
    await expect(
      api.createHold(11, { seatIds: [], requestId: 'r' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_seats' })
    await expect(
      api.createHold(11, { seatIds: [11001, 11001], requestId: 'r' }),
    ).rejects.toMatchObject({ status: 400, code: 'duplicate_seats' })
    await expect(
      api.createHold(11, {
        seatIds: [11001, 11002, 11003, 11004, 11005, 11006, 11007, 11008, 11009],
        requestId: 'r',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'seat_limit' })
    await expect(
      api.createHold(11, { seatIds: ['11001'], requestId: 'r' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_seats' })
  })

  it('rejects seats from another show as unknown', async () => {
    await expect(
      api.createHold(11, { seatIds: [12001], requestId: 'r' }),
    ).rejects.toMatchObject({ status: 400, code: 'unknown_seats', seatIds: [12001] })
  })

  it('returns a 409 with the conflicting seat ids', async () => {
    await api.createHold(11, { seatIds: [11001], requestId: 'r1' })
    await expect(
      api.createHold(11, { seatIds: [11001, 11002], requestId: 'r2' }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'seats_unavailable',
      seatIds: [11001],
    })
    const map = await api.getSeatMap(11)
    const statuses = Object.fromEntries(map.seats.map((seat) => [seat.id, seat.status]))
    expect(statuses[11002]).toBe('available')
  })

  it('closes holds inside the five-minute cutoff and after start', async () => {
    const seed = makeSeed()
    seed.shows.push({ id: 20, theatre_id: 1, movie_title: 'Soon', starts_at: at(3 * MINUTE) })
    seed.shows.push({ id: 21, theatre_id: 1, movie_title: 'Started', starts_at: at(-MINUTE) })
    const local = createFixtureApi({ now: () => clock, seed })

    await expect(
      local.createHold(20, { seatIds: [20001], requestId: 'r' }),
    ).rejects.toMatchObject({ status: 409, code: 'show_cutoff' })
    await expect(
      local.createHold(21, { seatIds: [21001], requestId: 'r' }),
    ).rejects.toMatchObject({ status: 409, code: 'show_started' })
  })

  it('surfaces transient failures and succeeds on retry', async () => {
    const flaky = makeApi({ faults: { hold: [{ status: 503 }] } })
    const request = { seatIds: [11001], requestId: 'retry-key' }
    await expect(flaky.createHold(11, request)).rejects.toMatchObject({ status: 503 })
    const held = await flaky.createHold(11, request)
    expect(held.status).toBe('held')
  })
})

describe('expiry', () => {
  it('reads a stale hold as expired and frees its seats', async () => {
    const held = await api.createHold(11, { seatIds: [11001], requestId: 'r' })
    clock += 5 * MINUTE

    expect((await api.getBooking(held.reference)).status).toBe('expired')
    const map = await api.getSeatMap(11)
    expect(map.seats.find((seat) => seat.id === 11001).status).toBe('available')
  })

  it('refuses to confirm or cancel an expired hold with 410', async () => {
    const held = await api.createHold(11, { seatIds: [11001], requestId: 'r' })
    clock += 5 * MINUTE
    await expect(
      api.confirmBooking(held.reference, { name: 'Asha', phone: '9876543210' }),
    ).rejects.toMatchObject({ status: 410, code: 'hold_expired' })
    await expect(api.cancelBooking(held.reference)).rejects.toMatchObject({
      status: 410,
      code: 'hold_expired',
    })
  })
})

describe('confirmation', () => {
  it('confirms a live hold with canonical phone and never echoes contact data', async () => {
    const held = await api.createHold(11, { seatIds: [11001], requestId: 'r' })
    clock += MINUTE
    const confirmed = await api.confirmBooking(held.reference, {
      name: '  Asha Rao ',
      phone: '9876543210',
    })
    expect(confirmed.status).toBe('confirmed')
    expect(confirmed.confirmed_at).toMatch(/\+05:30$/)
    expect(confirmed).not.toHaveProperty('phone')
    expect(confirmed).not.toHaveProperty('name')

    clock += MINUTE
    const lookup = await api.lookupBookings('98765 43210')
    expect(lookup.map((booking) => booking.reference)).toEqual([held.reference])
  })

  it('validates name and phone, and rejects non-holds', async () => {
    const held = await api.createHold(11, { seatIds: [11001], requestId: 'r' })
    await expect(
      api.confirmBooking(held.reference, { name: '', phone: '9876543210' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_name' })
    await expect(
      api.confirmBooking(held.reference, { name: 'Asha', phone: 'nope' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_phone' })

    await api.confirmBooking(held.reference, { name: 'Asha', phone: '9876543210' })
    await expect(
      api.confirmBooking(held.reference, { name: 'Asha', phone: '9876543210' }),
    ).rejects.toMatchObject({ status: 409, code: 'invalid_transition' })
  })

  it('rejects an expired hold at the equality boundary', async () => {
    const held = await api.createHold(11, { seatIds: [11001], requestId: 'r' })
    clock += 5 * MINUTE
    await expect(
      api.confirmBooking(held.reference, { name: 'Asha', phone: '9876543210' }),
    ).rejects.toMatchObject({ status: 410 })
  })
})

describe('cancellation', () => {
  it('cancels a live hold without contact details and releases seats', async () => {
    const held = await api.createHold(11, { seatIds: [11001, 11002], requestId: 'r' })
    const cancelled = await api.cancelBooking(held.reference)
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.cancelled_at).toMatch(/\+05:30$/)
    const map = await api.getSeatMap(11)
    expect(map.seats.find((seat) => seat.id === 11001).status).toBe('available')
    expect(map.seats.find((seat) => seat.id === 11002).status).toBe('available')
  })

  it('requires a matching normalized phone to cancel a confirmed booking', async () => {
    const held = await api.createHold(11, { seatIds: [11001], requestId: 'r' })
    await api.confirmBooking(held.reference, { name: 'Asha', phone: '9876543210' })

    await expect(
      api.cancelBooking(held.reference, { phone: '9999999999' }),
    ).rejects.toMatchObject({ status: 404, code: 'booking_not_found' })

    const cancelled = await api.cancelBooking(held.reference, {
      phone: '+91 98765 43210',
    })
    expect(cancelled.status).toBe('cancelled')

    await expect(
      api.cancelBooking(held.reference, { phone: '9876543210' }),
    ).rejects.toMatchObject({ status: 409, code: 'invalid_transition' })
  })
})

describe('lookup', () => {
  it('returns confirmed and cancelled history newest first', async () => {
    const first = await api.createHold(11, { seatIds: [11001], requestId: 'r1' })
    await api.confirmBooking(first.reference, { name: 'Asha', phone: '9876543210' })
    clock += MINUTE
    const second = await api.createHold(12, { seatIds: [12001], requestId: 'r2' })
    await api.confirmBooking(second.reference, { name: 'Asha', phone: '9876543210' })
    await api.cancelBooking(second.reference, { phone: '9876543210' })

    const results = await api.lookupBookings('9876543210')
    expect(results.map((booking) => booking.reference)).toEqual([
      second.reference,
      first.reference,
    ])
    expect(results.map((booking) => booking.status)).toEqual(['cancelled', 'confirmed'])
  })

  it('returns an empty list for an unmatched phone and rejects invalid ones', async () => {
    expect(await api.lookupBookings('9000000000')).toEqual([])
    await expect(api.lookupBookings('12')).rejects.toMatchObject({
      status: 400,
      code: 'invalid_phone',
    })
  })
})

describe('operator', () => {
  it('lists upcoming shows in start order', async () => {
    const shows = await api.listOperatorShows()
    expect(shows.map((show) => show.id)).toEqual([13, 11, 12])
  })

  it('creates a show, snapshots inventory, and exposes it publicly', async () => {
    const created = await api.createOperatorShow({
      theatreId: 1,
      movieTitle: '  New Film  ',
      startsAt: at(5 * HOUR),
    })
    expect(created).toMatchObject({
      theatre_id: 1,
      theatre_name: 'Grand Cinema',
      movie_title: 'New Film',
      is_bookable: true,
    })
    expect(created.id).toBe(14)

    const list = await api.listOperatorShows()
    expect(list.map((show) => show.id)).toContain(14)
    const map = await api.getSeatMap(14)
    expect(map.seats).toHaveLength(12)
    expect(map.seats.every((seat) => seat.status === 'available')).toBe(true)
    const publicShows = await api.listShows(1)
    expect(publicShows.map((show) => show.id)).toContain(14)
  })

  it('validates operator input', async () => {
    await expect(
      api.createOperatorShow({ theatreId: 1, movieTitle: '', startsAt: at(HOUR) }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_title' })
    await expect(
      api.createOperatorShow({ theatreId: 999, movieTitle: 'X', startsAt: at(HOUR) }),
    ).rejects.toMatchObject({ status: 404, code: 'theatre_not_found' })
    await expect(
      api.createOperatorShow({ theatreId: 1, movieTitle: 'X', startsAt: at(-HOUR) }),
    ).rejects.toMatchObject({ status: 400, code: 'starts_at_in_past' })
    await expect(
      api.createOperatorShow({
        theatreId: 1,
        movieTitle: 'X',
        startsAt: '2026-12-06T18:30:00',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_starts_at' })
  })

  it('rejects a duplicate theatre and start time with 409', async () => {
    await expect(
      api.createOperatorShow({
        theatreId: 1,
        movieTitle: 'Clash',
        startsAt: at(2 * HOUR),
      }),
    ).rejects.toMatchObject({ status: 409, code: 'show_conflict' })
  })
})
