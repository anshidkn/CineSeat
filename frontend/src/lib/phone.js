const INDIA_MOBILE = /^[6-9]\d{9}$/

/**
 * Normalize a phone number to canonical E.164.
 *
 * Accepted inputs:
 * - `+919876543210`, `+1 415 555 0132` (explicit international form)
 * - `00919876543210` (international access prefix)
 * - `9876543210` (plain Indian mobile -> +91)
 * - `09876543210` (Indian trunk prefix -> +91)
 * - `919876543210`, `0919876543210` (India country code without `+`)
 *
 * Returns null for empty, alphabetic, or otherwise implausible numbers.
 */
export function normalizePhone(input) {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed) return null
  if (/[a-z]/i.test(trimmed)) return null

  let value = trimmed.replace(/[\s().-]/g, '')
  if (!/^\+?\d+$/.test(value)) return null

  if (value.startsWith('00')) {
    value = `+${value.slice(2)}`
  }

  if (value.startsWith('+')) {
    const digits = value.slice(1)
    if (!/^[1-9]\d{7,14}$/.test(digits)) return null
    return `+${digits}`
  }

  if (INDIA_MOBILE.test(value)) return `+91${value}`
  if (/^0[6-9]\d{9}$/.test(value)) return `+91${value.slice(1)}`
  if (/^91[6-9]\d{9}$/.test(value)) return `+${value}`
  if (/^091[6-9]\d{9}$/.test(value)) return `+91${value.slice(3)}`

  return null
}

/** Human-friendly display for a stored E.164 value (falls back gracefully). */
export function formatPhone(e164) {
  if (typeof e164 !== 'string') return ''
  if (/^\+91[6-9]\d{9}$/.test(e164)) {
    const national = e164.slice(3)
    return `+91 ${national.slice(0, 5)} ${national.slice(5)}`
  }
  return e164
}
