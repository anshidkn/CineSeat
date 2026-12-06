import { parseInstant } from './time.js'

export const BOOKING_STATUS_LABELS = {
  held: 'Held',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  expired: 'Expired',
}

/**
 * Effective status from the server's own clock. A held booking reads as
 * `expired` once `expires_at` is at or before the supplied server instant, even
 * if the persisted status is still `held`.
 */
export function effectiveBookingStatus(booking, nowMs) {
  if (!booking?.status) return 'unknown'
  if (booking.status !== 'held') return booking.status
  const expires = parseInstant(booking.expires_at)
  if (Number.isNaN(expires)) return booking.status
  const now = Number.isFinite(nowMs) ? nowMs : parseInstant(booking.server_time)
  if (!Number.isFinite(now)) return booking.status
  return now >= expires ? 'expired' : 'held'
}

export function bookingStatusLabel(status) {
  return BOOKING_STATUS_LABELS[status] ?? status ?? 'Unknown'
}

export function isLiveHold(booking, nowMs) {
  return effectiveBookingStatus(booking, nowMs) === 'held'
}

export function canConfirmBooking(booking, nowMs) {
  return effectiveBookingStatus(booking, nowMs) === 'held'
}

/** Holds may be dropped freely; confirmed bookings until showtime with proof. */
export function canCancelBooking(booking, nowMs) {
  const status = effectiveBookingStatus(booking, nowMs)
  if (status === 'held') return true
  if (status !== 'confirmed') return false
  const start = parseInstant(booking.show?.starts_at)
  const now = Number.isFinite(nowMs) ? nowMs : parseInstant(booking.server_time)
  return Number.isFinite(start) && Number.isFinite(now) ? now < start : false
}

export function seatLabels(seats) {
  return (seats ?? []).map((seat) => seat.label).filter(Boolean)
}

/** "A1", "A1 and A2", or "A1, A2 and A3". */
export function summarizeSeats(seats) {
  const labels = seatLabels(seats)
  if (labels.length === 0) return 'No seats'
  if (labels.length === 1) return labels[0]
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`
}

export function describeSeatCount(count) {
  return count === 1 ? '1 seat' : `${count} seats`
}
