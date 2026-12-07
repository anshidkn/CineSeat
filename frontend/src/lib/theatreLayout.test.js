import { describe, expect, it } from 'vitest'

import { createTestApi } from '../test/testApi.js'
import { describeLayout, fetchTheatreLayout, layoutFromSeats } from './theatreLayout.js'

describe('theatreLayout helpers', () => {
  it('derives the real rows and columns from a seat list', () => {
    const seats = [
      { id: 1, row: 1, column: 1 },
      { id: 2, row: 1, column: 2 },
      { id: 5, row: 3, column: 1 },
    ]
    expect(layoutFromSeats(seats)).toEqual({ rows: 3, columns: 2 })
  })

  it('rejects empty or malformed seat lists', () => {
    expect(layoutFromSeats([])).toBeNull()
    expect(layoutFromSeats([{ id: 1, row: 0, column: 1 }])).toBeNull()
    expect(layoutFromSeats([{ id: 1, row: 'a', column: 1 }])).toBeNull()
    expect(layoutFromSeats(null)).toBeNull()
  })

  it('describes layouts with real singular and plural forms', () => {
    expect(describeLayout({ rows: 8, columns: 12 })).toBe('8 rows · 12 seats per row')
    expect(describeLayout({ rows: 1, columns: 1 })).toBe('1 row · 1 seat per row')
    expect(describeLayout(null)).toBe('')
  })

  it('fetches a theatre layout from its earliest show seat map', async () => {
    const { api } = createTestApi()
    expect(await fetchTheatreLayout(api, 1)).toEqual({ rows: 2, columns: 4 })
    expect(await fetchTheatreLayout(api, 2)).toEqual({ rows: 2, columns: 3 })
  })
})
