const DEFAULT_MESSAGES = {
  400: 'That request could not be processed.',
  404: 'We could not find what you were looking for.',
  409: 'Someone else changed this booking. Please review the latest seats.',
  410: 'This hold has expired. Choose your seats again.',
  503: 'The booking service is briefly unavailable. Please try again.',
}

/**
 * @typedef {object} ApiErrorDetails
 * @property {string} [code]
 * @property {string} [message]
 * @property {number} [status]
 * @property {any[]} [seatIds]
 */

export class ApiError extends Error {
  /**
   * @param {ApiErrorDetails} [details]
   */
  constructor({ code = 'request_failed', message, status = 0, seatIds = [] } = {}) {
    super(message ?? DEFAULT_MESSAGES[status] ?? DEFAULT_MESSAGES[400])
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.seatIds = Array.isArray(seatIds) ? seatIds : []
  }

  get isNetworkError() {
    return this.status === 0
  }

  get isConflict() {
    return this.status === 409
  }

  get isExpired() {
    return this.status === 410
  }

  get isNotFound() {
    return this.status === 404
  }

  get isTransient() {
    return this.status === 503 || this.status === 0
  }

  get isSeatConflict() {
    return this.code === 'seats_unavailable' || this.seatIds.length > 0
  }
}

export function apiErrorFromResponse(status, payload) {
  return new ApiError({
    status,
    code: payload?.code ?? 'request_failed',
    message: payload?.message ?? DEFAULT_MESSAGES[status],
    seatIds: Array.isArray(payload?.seat_ids) ? payload.seat_ids : [],
  })
}

/**
 * Thin JSON client for the agreed contract. All methods resolve to the
 * unwrapped values the pages need (`theatres`, `shows`, a booking, a seat map).
 */
export function createHttpApi({ baseUrl = '/api', fetchImpl = globalThis.fetch } = {}) {
  /**
   * @typedef {object} RequestOptions
   * @property {string} [method]
   * @property {unknown} [body]
   * @property {AbortSignal} [signal]
   */
  /**
   * @param {string} path
   * @param {RequestOptions} [options]
   */
  async function request(path, { method = 'GET', body, signal } = {}) {
    const multipart = body instanceof FormData
    let response
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method,
        signal,
        headers: {
          Accept: 'application/json',
          ...(body === undefined || multipart ? {} : { 'Content-Type': 'application/json' }),
        },
        body: multipart ? body : JSON.stringify(body),
      })
    } catch (error) {
      if (error?.name === 'AbortError') throw error
      throw new ApiError({
        status: 0,
        code: 'network_error',
        message: 'Could not reach the booking service. Check your connection and try again.',
      })
    }

    let payload = null
    try {
      payload = await response.json()
    } catch {
      payload = null
    }

    if (!response.ok) throw apiErrorFromResponse(response.status, payload)
    return payload
  }

  return {
    listTheatres: () => request('/theatres/').then((data) => data?.theatres ?? []),

    listShows: (theatreId) =>
      request(`/theatres/${encodeURIComponent(theatreId)}/shows/`).then(
        (data) => data?.shows ?? [],
      ),

    getSeatMap: (showId) =>
      request(`/shows/${encodeURIComponent(showId)}/seats/`),

    createHold: (showId, { seatIds, requestId }) =>
      request(`/shows/${encodeURIComponent(showId)}/holds/`, {
        method: 'POST',
        body: { seat_ids: seatIds, request_id: requestId },
      }),

    getBooking: (reference) =>
      request(`/bookings/${encodeURIComponent(reference)}/`),

    confirmBooking: (reference, { name, phone }) =>
      request(`/bookings/${encodeURIComponent(reference)}/confirm/`, {
        method: 'POST',
        body: { name, phone },
      }),

    lookupBookings: (phone) =>
      request('/bookings/lookup/', { method: 'POST', body: { phone } }).then(
        (data) => data?.bookings ?? [],
      ),

    cancelBooking: (reference, /** @type {{phone?: string}} */ { phone } = {}) =>
      request(`/bookings/${encodeURIComponent(reference)}/cancel/`, {
        method: 'POST',
        body: phone ? { phone } : {},
      }),

    saveMovieArtwork: (id, form) =>
      request(`/operator/movies/${encodeURIComponent(id)}/artwork/`, { method: 'PATCH', body: form }),

    saveTheatreArtwork: (id, form) =>
      request(`/operator/theatres/${encodeURIComponent(id)}/artwork/`, { method: 'PATCH', body: form }),

    listOperatorShows: () =>
      request('/operator/shows/').then((data) => data?.shows ?? []),

    createOperatorShow: ({ theatreId, movieTitle, startsAt }) =>
      request('/operator/shows/', {
        method: 'POST',
        body: { theatre_id: theatreId, movie_title: movieTitle, starts_at: startsAt },
      }),

    /**
     * The contract exposes shows per theatre, not by id. Find one by walking
     * theatres so deep links to /shows/:id still render show details.
     */
    async getShow(showId) {
      const theatres = await this.listTheatres()
      const results = await Promise.allSettled(
        theatres.map((theatre) => this.listShows(theatre.id)),
      )

      const failures = []
      for (const result of results) {
        if (result.status === 'fulfilled') {
          const match = result.value.find((show) => String(show.id) === String(showId))
          if (match) return match
        } else {
          failures.push(result.reason)
        }
      }

      // Any failed theatre list leaves the search incomplete, so prefer the
      // most actionable failure instead of falsely claiming the show is absent.
      if (failures.length > 0) {
        throw (
          failures.find((error) => error?.isTransient) ??
          failures.find((error) => !error?.isNotFound) ??
          failures[0]
        )
      }

      throw new ApiError({
        status: 404,
        code: 'show_not_found',
        message: 'That show could not be found.',
      })
    },
  }
}
