import { describe, expect, it } from 'vitest'

import { formatPhone, normalizePhone } from './phone.js'

describe('normalizePhone', () => {
  it('accepts plain ten-digit Indian mobiles as +91', () => {
    expect(normalizePhone('9876543210')).toBe('+919876543210')
    expect(normalizePhone(' 98765 43210 ')).toBe('+919876543210')
    expect(normalizePhone('98765-43210')).toBe('+919876543210')
    expect(normalizePhone('(98765) 43210')).toBe('+919876543210')
  })

  it('accepts already-canonical E.164', () => {
    expect(normalizePhone('+919876543210')).toBe('+919876543210')
    expect(normalizePhone('+1 415 555 0132')).toBe('+14155550132')
    expect(normalizePhone('+44 20 7946 0958')).toBe('+442079460958')
  })

  it('accepts Indian trunk and country-code forms', () => {
    expect(normalizePhone('09876543210')).toBe('+919876543210')
    expect(normalizePhone('919876543210')).toBe('+919876543210')
    expect(normalizePhone('0919876543210')).toBe('+919876543210')
    expect(normalizePhone('00919876543210')).toBe('+919876543210')
  })

  it('rejects malformed values', () => {
    expect(normalizePhone('')).toBeNull()
    expect(normalizePhone('   ')).toBeNull()
    expect(normalizePhone('phone')).toBeNull()
    expect(normalizePhone('12345')).toBeNull()
    expect(normalizePhone('+0123456789')).toBeNull()
    expect(normalizePhone('5876543210')).toBeNull()
    expect(normalizePhone('9876543210000000')).toBeNull()
    expect(normalizePhone(null)).toBeNull()
    expect(normalizePhone(9876543210)).toBeNull()
  })

  it('is idempotent', () => {
    const canonical = normalizePhone('9876543210')
    expect(normalizePhone(canonical)).toBe(canonical)
  })
})

describe('formatPhone', () => {
  it('spaces out Indian numbers for display', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210')
    expect(formatPhone('+14155550132')).toBe('+14155550132')
    expect(formatPhone(null)).toBe('')
  })
})
