import { describe, expect, it } from 'vitest'

import {
  formatDate,
  formatDateLong,
  formatDateTime,
  formatDateTimeWithZone,
  formatDuration,
  formatTime,
  fromKolkataInputValue,
  hasMinimumLead,
  parseInstant,
  toIsoWithOffset,
  toKolkataInputValue,
} from './time.js'

const evening = '2026-12-06T13:00:00Z' // 6:30 pm in Asia/Kolkata

describe('Asia/Kolkata formatting', () => {
  it('projects UTC instants into IST', () => {
    expect(formatDate(evening)).toBe('Sun 6 Dec')
    expect(formatTime(evening)).toBe('6:30 pm')
    expect(formatDateTime(evening)).toBe('Sun 6 Dec, 6:30 pm')
    expect(formatDateTimeWithZone(evening)).toBe('Sun 6 Dec, 6:30 pm IST')
    expect(formatDateLong(evening)).toBe('6 December 2026')
  })

  it('rolls the date for late UTC times', () => {
    expect(formatDate('2026-12-07T00:05:00Z')).toBe('Mon 7 Dec')
    expect(formatTime('2026-12-07T00:05:00Z')).toBe('5:35 am')
  })

  it('shows noon and midnight correctly', () => {
    expect(formatTime('2026-12-06T06:30:00Z')).toBe('12:00 pm')
    expect(formatTime('2026-12-06T18:29:59Z')).toBe('11:59 pm')
  })

  it('supports seconds and rejects invalid input', () => {
    expect(formatTime('2026-12-06T13:00:05Z', { seconds: true })).toBe('6:30:05 pm')
    expect(formatDate('not-a-date')).toBe('')
    expect(formatDateTime(undefined)).toBe('')
  })
})

describe('duration formatting', () => {
  it('formats minute clocks and hour clocks', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(1)).toBe('0:01')
    expect(formatDuration(59_000)).toBe('0:59')
    expect(formatDuration(60_000)).toBe('1:00')
    expect(formatDuration(3_599_000)).toBe('59:59')
    expect(formatDuration(3_600_000)).toBe('1:00:00')
    expect(formatDuration(3_905_000)).toBe('1:05:05')
    expect(formatDuration(-500)).toBe('0:00')
  })
})

describe('offset-preserving ISO helpers', () => {
  it('writes +05:30 offsets', () => {
    expect(toIsoWithOffset(Date.UTC(2026, 11, 6, 13, 0, 0))).toBe(
      '2026-12-06T18:30:00.000+05:30',
    )
  })

  it('round-trips a datetime-local value as IST', () => {
    expect(toKolkataInputValue(Date.UTC(2026, 11, 6, 13, 0, 0))).toBe('2026-12-06T18:30')
    expect(fromKolkataInputValue('2026-12-06T18:30')).toBe(
      '2026-12-06T18:30:00.000+05:30',
    )
  })

  it('rejects impossible wall times', () => {
    expect(fromKolkataInputValue('2026-02-30T10:00')).toBeNull()
    expect(fromKolkataInputValue('2026-12-06')).toBeNull()
    expect(fromKolkataInputValue('')).toBeNull()
  })

  it('parses offsets and epoch values', () => {
    expect(parseInstant('2026-12-06T18:30:00+05:30')).toBe(Date.UTC(2026, 11, 6, 13, 0, 0))
    expect(parseInstant(1000)).toBe(1000)
    expect(Number.isNaN(parseInstant(null))).toBe(true)
  })
})

describe('show lead time', () => {
  const start = Date.UTC(2026, 11, 6, 13, 0, 0)

  it('requires at least the given lead', () => {
    expect(hasMinimumLead(start, start - 5 * 60_000, 5 * 60_000)).toBe(true)
    expect(hasMinimumLead(start, start - 5 * 60_000 + 1, 5 * 60_000)).toBe(false)
    expect(hasMinimumLead(start, start, 5 * 60_000)).toBe(false)
  })
})
