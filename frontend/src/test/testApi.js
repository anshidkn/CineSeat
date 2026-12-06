import { createFixtureApi } from '../api/fixtures.js'
import { toIsoWithOffset } from '../lib/time.js'

/** Fixed anchor: 6 Dec 2026, 15:30 IST (10:00 UTC). */
export const BASE = Date.UTC(2026, 11, 6, 10, 0, 0)
export const HOUR = 60 * 60 * 1000
export const MINUTE = 60 * 1000

const iso = (epochMs) => toIsoWithOffset(epochMs)

export const TEST_SHOWS = [
  { id: 11, theatre_id: 1, movie_title: 'Film A', starts_at: iso(BASE + 2 * HOUR) },
  { id: 12, theatre_id: 1, movie_title: 'Film B', starts_at: iso(BASE + 4 * HOUR) },
  { id: 13, theatre_id: 2, movie_title: 'Film C', starts_at: iso(BASE + 3 * HOUR) },
]

export function makeTestSeed({ shows = TEST_SHOWS, bookings = [] } = {}) {
  return {
    theatres: [
      { id: 1, slug: 'grand', name: 'Grand Cinema', layout: { rows: 2, columns: 4 } },
      { id: 2, slug: 'riverside', name: 'Riverside', layout: { rows: 2, columns: 3 } },
    ],
    shows,
    bookings,
  }
}

/**
 * Fixture API on a controllable clock so hold expiry is deterministic without
 * touching the machine clock.
 */
export function createTestApi({ seed = makeTestSeed(), faults, referenceFactory } = {}) {
  let clock = BASE
  const api = createFixtureApi({
    now: () => clock,
    seed,
    faults,
    referenceFactory,
  })
  return {
    api,
    advance(ms) {
      clock += ms
    },
    setClock(ms) {
      clock = ms
    },
    now() {
      return clock
    },
  }
}
