import { describe, expect, it } from 'vitest'

import {
  bookingStatusLabel,
  canCancelBooking,
  canConfirmBooking,
  describeSeatCount,
  effectiveBookingStatus,
  isLiveHold,
  summarizeSeats,
} from './booking.js'

const now = Date.UTC(2026, 11, 6, 13, 0, 0)

function booking(overrides = {}) {
  return {
    reference: 'CS-00001',
    status: 'held',
    show: { starts_at: new Date(now + 60 * 60_000).toISOString() },
    seats: [
      { id: 1, label: 'A1' },
      { id: 2, label: 'A2' },
    ],
    expires_at: new Date(now + 5 * 60_000).toISOString(),
    server_time: new Date(now).toISOString(),
    confirmed_at: null,
    cancelled_at: null,
    ...overrides,
  }
}

describe('effectiveBookingStatus', () => {
  it('keeps a live hold when expiry is in the future', () => {
    expect(effectiveBookingStatus(booking(), now)).toBe('held')
  })

  it('reads a past expiry as expired even when stored as held', () => {
    expect(effectiveBookingStatus(booking(), now + 5 * 60_000)).toBe('expired')
    expect(effectiveBookingStatus(booking(), now + 6 * 60_000)).toBe('expired')
  })

  it('falls back to the response server_time', () => {
    const stale = booking({
      server_time: new Date(now + 10 * 60_000).toISOString(),
    })
    expect(effectiveBookingStatus(stale)).toBe('expired')
  })

  it('passes through terminal statuses', () => {
    expect(effectiveBookingStatus(booking({ status: 'confirmed' }), now)).toBe('confirmed')
    expect(effectiveBookingStatus(booking({ status: 'cancelled' }), now)).toBe('cancelled')
    expect(effectiveBookingStatus(null, now)).toBe('unknown')
  })
})

describe('transition eligibility', () => {
  it('confirms only a live hold', () => {
    expect(canConfirmBooking(booking(), now)).toBe(true)
    expect(canConfirmBooking(booking(), now + 5 * 60_000)).toBe(false)
    expect(canConfirmBooking(booking({ status: 'confirmed' }), now)).toBe(false)
  })

  it('cancels live holds and confirmed bookings before showtime', () => {
    expect(canCancelBooking(booking(), now)).toBe(true)
    expect(canCancelBooking(booking({ status: 'confirmed' }), now)).toBe(true)
    expect(
      canCancelBooking(
        booking({
          status: 'confirmed',
          show: { starts_at: new Date(now - 1).toISOString() },
        }),
        now,
      ),
    ).toBe(false)
    expect(canCancelBooking(booking({ status: 'cancelled' }), now)).toBe(false)
  })

  it('reports live holds', () => {
    expect(isLiveHold(booking(), now)).toBe(true)
    expect(isLiveHold(booking(), now + 6 * 60_000)).toBe(false)
  })
})

describe('seat copy', () => {
  it('summarizes seat labels naturally', () => {
    expect(summarizeSeats([])).toBe('No seats')
    expect(summarizeSeats([{ label: 'A1' }])).toBe('A1')
    expect(summarizeSeats([{ label: 'A1' }, { label: 'A2' }])).toBe('A1 and A2')
    expect(summarizeSeats([{ label: 'A1' }, { label: 'A2' }, { label: 'A3' }])).toBe(
      'A1, A2 and A3',
    )
  })

  it('describes counts and labels', () => {
    expect(describeSeatCount(1)).toBe('1 seat')
    expect(describeSeatCount(3)).toBe('3 seats')
    expect(bookingStatusLabel('held')).toBe('Held')
    expect(bookingStatusLabel('unknown-x')).toBe('unknown-x')
  })
})
