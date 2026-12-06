import { describe, expect, it, vi } from 'vitest'

import { ApiError, apiErrorFromResponse, createHttpApi } from './client.js'

function jsonResponse(body, { status = 200 } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }
}

describe('ApiError', () => {
  it('classifies status codes and seat conflicts', () => {
    const conflict = new ApiError({
      status: 409,
      code: 'seats_unavailable',
      message: 'Some seats are no longer available.',
      seatIds: [1, 2],
    })
    expect(conflict.isConflict).toBe(true)
    expect(conflict.isSeatConflict).toBe(true)
    expect(conflict.isTransient).toBe(false)

    expect(new ApiError({ status: 410 }).isExpired).toBe(true)
    expect(new ApiError({ status: 404 }).isNotFound).toBe(true)
    expect(new ApiError({ status: 503 }).isTransient).toBe(true)
    expect(new ApiError({ status: 0 }).isNetworkError).toBe(true)
  })

  it('uses the provided payload and defaults safely', () => {
    const fromPayload = apiErrorFromResponse(409, {
      code: 'seats_unavailable',
      message: 'Taken.',
      seat_ids: [7],
    })
    expect(fromPayload).toMatchObject({ code: 'seats_unavailable', message: 'Taken.', seatIds: [7] })

    const defaults = apiErrorFromResponse(410, null)
    expect(defaults.message).toMatch(/expired/i)
    expect(defaults.seatIds).toEqual([])
  })
})

describe('createHttpApi', () => {
  it('unwraps list responses and encodes identifiers', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url === '/api/theatres/') return jsonResponse({ theatres: [{ id: 1 }] })
      if (url === '/api/theatres/7/shows/') return jsonResponse({ shows: [{ id: 9 }] })
      throw new Error(`unexpected ${url}`)
    })
    const api = createHttpApi({ baseUrl: '/api', fetchImpl })

    await expect(api.listTheatres()).resolves.toEqual([{ id: 1 }])
    await expect(api.listShows(7)).resolves.toEqual([{ id: 9 }])
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      '/api/theatres/7/shows/',
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('sends the hold body with seat_ids and request_id', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ reference: 'CS-1' }))
    const api = createHttpApi({ fetchImpl })

    await api.createHold('4', { seatIds: [11, 12], requestId: 'request-1' })

    const [url, options] = fetchImpl.mock.calls[0]
    expect(url).toBe('/api/shows/4/holds/')
    expect(options.method).toBe('POST')
    expect(options.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(options.body)).toEqual({ seat_ids: [11, 12], request_id: 'request-1' })
  })

  it('maps confirm, cancel, lookup, and operator bodies to the contract', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ reference: 'CS-1', bookings: [] }))
    const api = createHttpApi({ fetchImpl })

    await api.confirmBooking('CS-1', { name: 'Asha', phone: '+919876543210' })
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({
      name: 'Asha',
      phone: '+919876543210',
    })

    await api.cancelBooking('CS-1', { phone: '9876543210' })
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ phone: '9876543210' })

    await api.cancelBooking('CS-1', {})
    expect(JSON.parse(fetchImpl.mock.calls[2][1].body)).toEqual({})

    await api.lookupBookings('+919876543210')
    expect(JSON.parse(fetchImpl.mock.calls[3][1].body)).toEqual({ phone: '+919876543210' })

    await api.createOperatorShow({
      theatreId: 2,
      movieTitle: 'New Film',
      startsAt: '2026-12-06T18:30:00.000+05:30',
    })
    expect(JSON.parse(fetchImpl.mock.calls[4][1].body)).toEqual({
      theatre_id: 2,
      movie_title: 'New Film',
      starts_at: '2026-12-06T18:30:00.000+05:30',
    })
  })

  it('throws ApiError with seat ids from an error response', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        { code: 'seats_unavailable', message: 'Taken.', seat_ids: [3, 4] },
        { status: 409 },
      ),
    )
    const api = createHttpApi({ fetchImpl })

    await expect(api.createHold('4', { seatIds: [3, 4], requestId: 'r' })).rejects.toMatchObject({
      status: 409,
      code: 'seats_unavailable',
      seatIds: [3, 4],
    })
  })

  it('wraps network failures and tolerates non-JSON errors', async () => {
    const network = createHttpApi({
      fetchImpl: vi.fn(async () => {
        throw new TypeError('failed to fetch')
      }),
    })
    await expect(network.listTheatres()).rejects.toMatchObject({
      status: 0,
      code: 'network_error',
      isNetworkError: true,
    })

    const nonJson = createHttpApi({
      fetchImpl: vi.fn(async () => ({
        ok: false,
        status: 500,
        json: async () => {
          throw new Error('not json')
        },
      })),
    })
    const error = await nonJson.listTheatres().catch((caught) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(500)
    expect(error.message).toMatch(/could not be processed/i)
  })

  it('finds a show by walking theatres, and reports a missing show', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url === '/api/theatres/') {
        return jsonResponse({ theatres: [{ id: 1 }, { id: 2 }] })
      }
      if (url === '/api/theatres/1/shows/') {
        return jsonResponse({ shows: [{ id: 5, movie_title: 'First' }] })
      }
      if (url === '/api/theatres/2/shows/') {
        return jsonResponse({ shows: [{ id: 9, movie_title: 'Second' }] })
      }
      throw new Error(`unexpected ${url}`)
    })

    const api = createHttpApi({ fetchImpl })
    await expect(api.getShow('9')).resolves.toMatchObject({ id: 9, movie_title: 'Second' })
    await expect(api.getShow('404')).rejects.toMatchObject({
      status: 404,
      code: 'show_not_found',
    })
  })
})
