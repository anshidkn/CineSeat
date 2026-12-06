import { TIME_ZONE_OFFSET_MINUTES } from '../config.js'

// India observes a single offset and no daylight saving, so a fixed +05:30
// projection is exact. Keeping formatting manual makes output deterministic
// across browsers and test environments.
const OFFSET_MS = TIME_ZONE_OFFSET_MINUTES * 60 * 1000

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** Parse an ISO instant or epoch milliseconds; returns NaN when unusable. */
export function parseInstant(value) {
  if (value === null || value === undefined || value === '') return Number.NaN
  if (typeof value === 'number') return Number.isFinite(value) ? value : Number.NaN
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? Number.NaN : parsed
}

function kolkataParts(value) {
  const epoch = parseInstant(value)
  if (Number.isNaN(epoch)) return null
  const shifted = new Date(epoch + OFFSET_MS)
  return {
    epoch,
    weekday: shifted.getUTCDay(),
    day: shifted.getUTCDate(),
    month: shifted.getUTCMonth(),
    year: shifted.getUTCFullYear(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds(),
    milliseconds: shifted.getUTCMilliseconds(),
  }
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function to12Hour(hours) {
  const suffix = hours >= 12 ? 'pm' : 'am'
  const hour = hours % 12 === 0 ? 12 : hours % 12
  return { hour, suffix }
}

/** e.g. "Sun 6 Dec" */
export function formatDate(value) {
  const parts = kolkataParts(value)
  if (!parts) return ''
  return `${WEEKDAYS[parts.weekday]} ${parts.day} ${MONTHS_SHORT[parts.month]}`
}

/** e.g. "6 December 2026" */
export function formatDateLong(value) {
  const parts = kolkataParts(value)
  if (!parts) return ''
  return `${parts.day} ${MONTHS_LONG[parts.month]} ${parts.year}`
}

/** e.g. "6:30 pm" (or "6:30:05 pm" with seconds). */
export function formatTime(value, { seconds = false } = {}) {
  const parts = kolkataParts(value)
  if (!parts) return ''
  const { hour, suffix } = to12Hour(parts.hours)
  const base = `${hour}:${pad(parts.minutes)}`
  return `${seconds ? `${base}:${pad(parts.seconds)}` : base} ${suffix}`
}

/** e.g. "Sun 6 Dec, 6:30 pm". */
export function formatDateTime(value) {
  const parts = kolkataParts(value)
  if (!parts) return ''
  return `${formatDate(value)}, ${formatTime(value)}`
}

/** e.g. "Sun 6 Dec, 6:30 pm IST". */
export function formatDateTimeWithZone(value) {
  const dateTime = formatDateTime(value)
  return dateTime ? `${dateTime} IST` : ''
}

/** Countdown clock: "4:59" under an hour, "1:04:59" above it. */
export function formatDuration(remainingMs) {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`
  return `${minutes}:${pad(seconds)}`
}

/** Build an ISO 8601 instant with an explicit +05:30 offset. */
export function toIsoWithOffset(epochMs, offsetMinutes = TIME_ZONE_OFFSET_MINUTES) {
  if (!Number.isFinite(epochMs)) return null
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const absolute = Math.abs(offsetMinutes)
  const offsetHours = pad(Math.floor(absolute / 60))
  const offsetMins = pad(absolute % 60)
  const shifted = new Date(epochMs + offsetMinutes * 60 * 1000)
  const date = `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(
    shifted.getUTCDate(),
  )}`
  const time = `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(
    shifted.getUTCSeconds(),
  )}.${String(shifted.getUTCMilliseconds()).padStart(3, '0')}`
  return `${date}T${time}${sign}${offsetHours}:${offsetMins}`
}

/** Value for an <input type="datetime-local"> in IST wall-clock time. */
export function toKolkataInputValue(epochMs) {
  if (!Number.isFinite(epochMs)) return ''
  const shifted = new Date(epochMs + OFFSET_MS)
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(
    shifted.getUTCDate(),
  )}T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`
}

/**
 * Convert an IST wall-clock form value ("2026-12-06T18:30") to an ISO instant
 * with a +05:30 offset. Returns null when the value is not a valid wall time.
 */
export function fromKolkataInputValue(value) {
  if (typeof value !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim())
  if (!match) return null
  const [, year, month, day, hours, minutes, seconds = '00'] = match
  const numeric = [year, month, day, hours, minutes, seconds].map(Number)
  const epoch = Date.UTC(numeric[0], numeric[1] - 1, numeric[2], numeric[3], numeric[4], numeric[5])
  const check = new Date(epoch)
  const valid =
    check.getUTCFullYear() === numeric[0] &&
    check.getUTCMonth() === numeric[1] - 1 &&
    check.getUTCDate() === numeric[2] &&
    check.getUTCHours() === numeric[3] &&
    check.getUTCMinutes() === numeric[4]
  if (!valid) return null
  return toIsoWithOffset(epoch - OFFSET_MS)
}

/** True when a show is still at least `leadMs` away from starting. */
export function hasMinimumLead(startsAt, nowMs, leadMs) {
  const start = parseInstant(startsAt)
  if (Number.isNaN(start) || !Number.isFinite(nowMs)) return false
  return start - nowMs >= leadMs
}
