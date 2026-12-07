import { HOLD_MS, MAX_SEATS_PER_BOOKING, MIN_LEAD_MS } from '../config.js'
import { normalizePhone } from '../lib/phone.js'
import { parseInstant, toIsoWithOffset } from '../lib/time.js'
import { ApiError } from './client.js'

export const DEMO_PHONE = '+919876543210'
export const DEMO_NAME = 'Asha Rao'

const ROW_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const HALF_HOUR = 30 * 60 * 1000

function rowLetter(row) {
  return ROW_LETTERS[row - 1] ?? `R${row}`
}

function nextHalfHour(epochMs) {
  return Math.ceil(epochMs / HALF_HOUR) * HALF_HOUR
}

function iso(epochMs) {
  return toIsoWithOffset(epochMs)
}

/**
 * Demo seed with two theatres, different layouts, several shows, and one
 * confirmed plus one cancelled booking for the demo phone so lookup has data.
 */
export function makeDefaultSeed(anchorMs = Date.now()) {
  const anchor = new Date(anchorMs)
  const base = nextHalfHour(anchor.getTime() + 2 * 60 * 60 * 1000)
  const at = (offsetMs) => iso(base + offsetMs)

  return {
    theatres: [
      { id: 1, slug: 'grand-cinema', name: 'Grand Cinema', layout: { rows: 8, columns: 12 } },
      {
        id: 2,
        slug: 'riverside-screen',
        name: 'Riverside Screen',
        layout: { rows: 6, columns: 10 },
      },
    ],
    shows: [
      { id: 101, theatre_id: 1, movie_title: 'The Quiet Current', starts_at: at(0) },
      { id: 102, theatre_id: 1, movie_title: 'Monsoon Letters', starts_at: at(3 * 60 * 60 * 1000) },
      { id: 103, theatre_id: 1, movie_title: 'Late Night Reel', starts_at: at(26 * 60 * 60 * 1000) },
      { id: 201, theatre_id: 2, movie_title: 'Paper Lanterns', starts_at: at(60 * 60 * 1000) },
      { id: 202, theatre_id: 2, movie_title: 'The Last Tram', starts_at: at(28 * 60 * 60 * 1000) },
      {
        id: 203,
        theatre_id: 2,
        movie_title: 'Doors Open Soon',
        starts_at: iso(anchor.getTime() + 3 * 60 * 1000),
      },
    ],
    bookings: [
      {
        reference: 'CS-DEMO1',
        show_id: 101,
        labels: ['E5', 'E6'],
        status: 'confirmed',
        name: DEMO_NAME,
        phone: DEMO_PHONE,
        created_at: iso(anchor.getTime() - 2 * 60 * 60 * 1000),
        confirmed_at: iso(anchor.getTime() - 1.9 * 60 * 60 * 1000),
      },
      {
        reference: 'CS-DEMO2',
        show_id: 102,
        labels: ['C3', 'C4'],
        status: 'cancelled',
        name: DEMO_NAME,
        phone: DEMO_PHONE,
        created_at: iso(anchor.getTime() - 3 * 60 * 60 * 1000),
        confirmed_at: iso(anchor.getTime() - 2.9 * 60 * 60 * 1000),
        cancelled_at: iso(anchor.getTime() - 2.8 * 60 * 60 * 1000),
      },
    ],
  }
}

/**
 * In-memory implementation of the HTTP contract. It is deliberately close to
 * the documented server rules so the whole customer and operator flow can be
 * built and tested before the Django API lands: five-minute holds, server-time
 * expiry, idempotent hold keys, seat conflicts with ids, phone lookup, and open
 * operator show creation.
 */
export function createFixtureApi(options = {}) {
  const now = options.now ?? (() => Date.now())
  const latencyMs = options.latencyMs ?? 0
  const faultQueues = options.faults ?? {}
  const referenceFactory = options.referenceFactory

  const seed = options.seed ?? makeDefaultSeed(now())
  const theatres = seed.theatres.map((theatre) => ({
    ...theatre,
    layout: { ...theatre.layout },
  }))
  const shows = seed.shows.map((show) => ({ ...show }))
  const seedBookings = seed.bookings ?? []

  const theatreById = new Map(theatres.map((theatre) => [theatre.id, theatre]))
  const showById = new Map(shows.map((show) => [show.id, show]))
  const seatsByShow = new Map()
  const seatsByLabel = new Map()
  const bookings = new Map()
  const requestIndex = new Map()
  const allocation = new Map()
  const movies = new Map()
  let movieCounter = 0
  let referenceCounter = 0

  // Mirrors the backend Movie.title_key: one shared record per normalized title.
  function movieKey(title) {
    return String(title).trim().toLowerCase().replace(/\s+/g, ' ')
  }

  function movieFor(title) {
    const key = movieKey(title)
    let movie = movies.get(key)
    if (!movie) {
      movieCounter += 1
      movie = { id: movieCounter, titleKey: key, posterUrl: null, bannerUrl: null }
      movies.set(key, movie)
    }
    return movie
  }

  function partOf(form, field) {
    if (typeof form?.get !== 'function') return null
    const value = form.get(field)
    return value && typeof value !== 'string' ? value : null
  }

  function artworkResponse(movie) {
    return { id: movie.id, poster_url: movie.posterUrl, banner_url: movie.bannerUrl }
  }

  function tick() {
    if (latencyMs <= 0) return Promise.resolve()
    return new Promise((resolve) => setTimeout(resolve, latencyMs))
  }

  function consumeFault(operation) {
    const queue = faultQueues[operation]
    if (Array.isArray(queue) && queue.length > 0) {
      const fault = queue.shift()
      throw new ApiError({
        status: fault.status ?? 503,
        code: fault.code ?? 'service_unavailable',
        message:
          fault.message ??
          'The booking service is briefly unavailable. Please try again.',
        seatIds: fault.seatIds,
      })
    }
  }

  function fail(status, code, message, seatIds) {
    throw new ApiError({ status, code, message, seatIds })
  }

  function generateSeats(show) {
    const theatre = theatreById.get(show.theatre_id)
    const layout = theatre?.layout ?? { rows: 6, columns: 10 }
    const seats = []
    const labels = new Map()
    for (let row = 1; row <= layout.rows; row += 1) {
      for (let column = 1; column <= layout.columns; column += 1) {
        const id = show.id * 1000 + (row - 1) * layout.columns + column
        const label = `${rowLetter(row)}${column}`
        const seat = { id, label, row, column }
        seats.push(seat)
        labels.set(label, seat)
      }
    }
    seatsByShow.set(show.id, new Map(seats.map((seat) => [seat.id, seat])))
    seatsByLabel.set(show.id, labels)
  }

  for (const show of shows) generateSeats(show)

  function nextReference() {
    if (typeof referenceFactory === 'function') return referenceFactory()
    let reference
    do {
      referenceCounter += 1
      reference = `CS-${String(referenceCounter).padStart(5, '0')}`
    } while (bookings.has(reference))
    return reference
  }

  for (const seeded of seedBookings) {
    const show = showById.get(seeded.show_id)
    if (!show) continue
    const labels = seatsByLabel.get(show.id)
    const seats = (seeded.labels ?? []).map((label) => labels.get(label)).filter(Boolean)
    if (seats.length === 0) continue

    const reference = seeded.reference ?? nextReference()
    const createdAt = parseInstant(seeded.created_at)
    const expiresAt = seeded.expires_at ? parseInstant(seeded.expires_at) : createdAt + HOLD_MS
    const confirmedAt = seeded.confirmed_at ? parseInstant(seeded.confirmed_at) : null
    const cancelledAt = seeded.cancelled_at ? parseInstant(seeded.cancelled_at) : null

    const booking = {
      reference,
      showId: show.id,
      seatIds: seats.map((seat) => seat.id),
      requestId: seeded.request_id ?? `seed-${reference}`,
      status: seeded.status ?? 'confirmed',
      createdAt,
      updatedAt: cancelledAt ?? confirmedAt ?? createdAt,
      expiresAt,
      confirmedAt,
      cancelledAt,
      name: seeded.name ?? null,
      phone: seeded.phone ? normalizePhone(seeded.phone) : null,
    }
    bookings.set(reference, booking)
    if (booking.status === 'confirmed') {
      for (const seatId of booking.seatIds) allocation.set(seatId, reference)
    }
  }

  function requireTheatre(theatreId) {
    if (theatreId === null || theatreId === undefined || theatreId === '') {
      fail(400, 'invalid_request', 'Choose a theatre.')
    }
    const theatre = theatreById.get(Number(theatreId))
    if (!theatre) fail(404, 'theatre_not_found', 'That theatre could not be found.')
    return theatre
  }

  function requireShow(showId) {
    const show = showById.get(Number(showId))
    if (!show) fail(404, 'show_not_found', 'That show could not be found.')
    return show
  }

  function requireBooking(reference) {
    const booking = bookings.get(String(reference))
    if (!booking) fail(404, 'booking_not_found', 'That booking could not be found.')
    return booking
  }

  function isBookable(show, at) {
    return parseInstant(show.starts_at) - at >= MIN_LEAD_MS
  }

  function effectiveStatus(booking, at) {
    if (booking.status !== 'held') return booking.status
    return at >= booking.expiresAt ? 'expired' : 'held'
  }

  function showSummary(show, at) {
    const theatre = theatreById.get(show.theatre_id)
    const movie = movieFor(show.movie_title)
    return {
      id: show.id,
      theatre_id: show.theatre_id,
      theatre_name: theatre?.name ?? '',
      movie_title: show.movie_title,
      movie_id: movie.id,
      poster_url: movie.posterUrl,
      banner_url: movie.bannerUrl,
      theatre_image_url: theatre?.image_url ?? null,
      starts_at: show.starts_at,
      is_bookable: isBookable(show, at),
    }
  }

  function seatStatus(seatId, at) {
    const reference = allocation.get(seatId)
    if (!reference) return 'available'
    const booking = bookings.get(reference)
    if (!booking) return 'available'
    const status = effectiveStatus(booking, at)
    if (status === 'confirmed') return 'booked'
    if (status === 'held') return 'held'
    return 'available'
  }

  function serializeBooking(booking, at) {
    const show = showById.get(booking.showId)
    const seatIndex = seatsByShow.get(booking.showId)
    const seats = booking.seatIds
      .map((id) => ({ id, label: seatIndex.get(id)?.label ?? '' }))
      .sort((a, b) => a.id - b.id)

    return {
      reference: booking.reference,
      status: effectiveStatus(booking, at),
      show: showSummary(show, at),
      seats,
      expires_at: iso(booking.expiresAt),
      server_time: iso(at),
      confirmed_at: booking.confirmedAt != null ? iso(booking.confirmedAt) : null,
      cancelled_at: booking.cancelledAt != null ? iso(booking.cancelledAt) : null,
    }
  }

  function parseSeatIds(raw) {
    if (!Array.isArray(raw) || raw.length === 0) {
      fail(400, 'invalid_seats', 'Choose at least one seat.')
    }
    if (raw.length > MAX_SEATS_PER_BOOKING) {
      fail(400, 'seat_limit', `Choose no more than ${MAX_SEATS_PER_BOOKING} seats.`)
    }
    if (raw.some((id) => !Number.isInteger(id))) {
      fail(400, 'invalid_seats', 'Seat identifiers must be whole numbers.')
    }
    if (new Set(raw).size !== raw.length) {
      fail(400, 'duplicate_seats', 'Each seat can only be selected once.')
    }
    return [...raw].sort((a, b) => a - b)
  }

  function sameSeats(left, right) {
    if (left.length !== right.length) return false
    return left.every((id, index) => id === right[index])
  }

  return {
    mode: 'fixtures',

    async listTheatres() {
      await tick()
      consumeFault('theatres')
      return theatres
        .map(({ id, slug, name, image_url }) => ({ id, slug, name, image_url: image_url ?? null }))
        .sort((a, b) => a.id - b.id)
    },

    async listShows(theatreId) {
      await tick()
      consumeFault('shows')
      const at = now()
      const theatre = requireTheatre(theatreId)
      return shows
        .filter((show) => show.theatre_id === theatre.id)
        .sort((a, b) => parseInstant(a.starts_at) - parseInstant(b.starts_at))
        .map((show) => showSummary(show, at))
    },

    async getShow(showId) {
      await tick()
      consumeFault('shows')
      return showSummary(requireShow(showId), now())
    },

    async getSeatMap(showId) {
      await tick()
      consumeFault('seatMap')
      const at = now()
      const show = requireShow(showId)
      const seats = [...seatsByShow.get(show.id).values()].map((seat) => ({
        id: seat.id,
        label: seat.label,
        row: seat.row,
        column: seat.column,
        status: seatStatus(seat.id, at),
      }))
      return {
        show_id: show.id,
        server_time: iso(at),
        is_bookable: isBookable(show, at),
        seats,
      }
    },

    async createHold(showId, { seatIds, requestId } = {}) {
      await tick()
      consumeFault('hold')
      const at = now()
      const show = requireShow(showId)

      if (typeof requestId !== 'string' || requestId.trim() === '') {
        fail(400, 'invalid_request', 'A request key is required for every hold attempt.')
      }
      const ids = parseSeatIds(seatIds)

      const key = `${show.id}:${requestId}`
      if (requestIndex.has(key)) {
        const existing = bookings.get(requestIndex.get(key))
        if (!sameSeats(existing.seatIds, ids)) {
          fail(
            409,
            'request_key_conflict',
            'That request key was already used for a different set of seats.',
            ids,
          )
        }
        return serializeBooking(existing, at)
      }

      const start = parseInstant(show.starts_at)
      if (at >= start) {
        fail(409, 'show_started', 'This show has already started.')
      }
      if (start - at < MIN_LEAD_MS) {
        fail(409, 'show_cutoff', 'Holds close five minutes before showtime.')
      }

      const inventory = seatsByShow.get(show.id)
      const unknown = ids.filter((id) => !inventory.has(id))
      if (unknown.length > 0) {
        fail(400, 'unknown_seats', 'Some seats do not belong to this show.', unknown)
      }

      const taken = ids.filter((id) => seatStatus(id, at) !== 'available')
      if (taken.length > 0) {
        fail(409, 'seats_unavailable', 'Some seats are no longer available.', taken)
      }

      const reference = nextReference()
      const booking = {
        reference,
        showId: show.id,
        seatIds: ids,
        requestId,
        status: 'held',
        createdAt: at,
        updatedAt: at,
        expiresAt: at + HOLD_MS,
        confirmedAt: null,
        cancelledAt: null,
        name: null,
        phone: null,
      }
      bookings.set(reference, booking)
      requestIndex.set(key, reference)
      for (const seatId of ids) allocation.set(seatId, reference)
      return serializeBooking(booking, at)
    },

    async getBooking(reference) {
      await tick()
      consumeFault('booking')
      return serializeBooking(requireBooking(reference), now())
    },

    async confirmBooking(reference, { name, phone } = {}) {
      await tick()
      consumeFault('confirm')
      const at = now()
      const booking = requireBooking(reference)
      const status = effectiveStatus(booking, at)

      if (status === 'expired') {
        fail(410, 'hold_expired', 'This hold has expired. Choose your seats again.')
      }
      if (status !== 'held') {
        fail(409, 'invalid_transition', 'Only a live hold can be confirmed.')
      }

      const cleanedName = typeof name === 'string' ? name.trim() : ''
      if (cleanedName === '') {
        fail(400, 'invalid_name', 'Enter the name for the booking.')
      }
      if (cleanedName.length > 120) {
        fail(400, 'invalid_name', 'Use 120 characters or fewer for the name.')
      }
      const normalizedPhone = normalizePhone(phone)
      if (!normalizedPhone) {
        fail(400, 'invalid_phone', 'Enter a valid phone number.')
      }

      booking.status = 'confirmed'
      booking.confirmedAt = at
      booking.updatedAt = at
      booking.name = cleanedName
      booking.phone = normalizedPhone
      return serializeBooking(booking, at)
    },

    async cancelBooking(reference, { phone } = {}) {
      await tick()
      consumeFault('cancel')
      const at = now()
      const booking = requireBooking(reference)
      const status = effectiveStatus(booking, at)

      if (status === 'expired') {
        fail(410, 'hold_expired', 'This hold has expired and cannot be cancelled.')
      }
      if (status === 'cancelled') {
        fail(409, 'invalid_transition', 'This booking is already cancelled.')
      }

      if (status === 'confirmed') {
        const show = showById.get(booking.showId)
        if (at >= parseInstant(show.starts_at)) {
          fail(409, 'show_started', 'A booking cannot be cancelled after the show starts.')
        }
        const normalizedPhone = normalizePhone(phone)
        if (!normalizedPhone) {
          fail(400, 'invalid_phone', 'Enter the phone number used for this booking.')
        }
        if (normalizedPhone !== booking.phone) {
          fail(
            404,
            'booking_not_found',
            'No confirmed booking matches that phone number and reference.',
          )
        }
      }

      booking.status = 'cancelled'
      booking.cancelledAt = at
      booking.updatedAt = at
      for (const seatId of booking.seatIds) {
        if (allocation.get(seatId) === booking.reference) allocation.delete(seatId)
      }
      return serializeBooking(booking, at)
    },

    async lookupBookings(phone) {
      await tick()
      consumeFault('lookup')
      const at = now()
      const normalizedPhone = normalizePhone(phone)
      if (!normalizedPhone) {
        fail(400, 'invalid_phone', 'Enter a valid phone number.')
      }
      const matches = [...bookings.values()]
        .filter(
          (booking) =>
            booking.phone === normalizedPhone &&
            booking.confirmedAt != null &&
            (booking.status === 'confirmed' || booking.status === 'cancelled'),
        )
        .sort((a, b) => {
          if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt
          return a.reference.localeCompare(b.reference)
        })
        .map((booking) => serializeBooking(booking, at))
      return matches
    },

    async listOperatorShows() {
      await tick()
      consumeFault('operatorShows')
      const at = now()
      return shows
        .filter((show) => parseInstant(show.starts_at) > at)
        .sort((a, b) => parseInstant(a.starts_at) - parseInstant(b.starts_at))
        .map((show) => showSummary(show, at))
    },

    async createOperatorShow({ theatreId, movieTitle, startsAt } = {}) {
      await tick()
      consumeFault('createShow')
      const at = now()
      const theatre = requireTheatre(theatreId)

      const title = typeof movieTitle === 'string' ? movieTitle.trim() : ''
      if (title === '') fail(400, 'invalid_title', 'Enter a movie title.')
      if (title.length > 200) {
        fail(400, 'invalid_title', 'Use 200 characters or fewer for the movie title.')
      }

      if (typeof startsAt !== 'string' || !/(Z|[+-]\d{2}:\d{2})$/.test(startsAt.trim())) {
        fail(400, 'invalid_starts_at', 'Provide a start time with an explicit timezone offset.')
      }
      const start = parseInstant(startsAt)
      if (Number.isNaN(start)) {
        fail(400, 'invalid_starts_at', 'The start time is not a valid date.')
      }
      if (start <= at) {
        fail(400, 'starts_at_in_past', 'Choose a showtime in the future.')
      }
      const duplicate = shows.some(
        (show) => show.theatre_id === theatre.id && parseInstant(show.starts_at) === start,
      )
      if (duplicate) {
        fail(409, 'show_conflict', 'That theatre already has a show at this start time.')
      }

      const nextId = shows.reduce((max, show) => Math.max(max, show.id), 0) + 1
      const movie = movieFor(title)
      const show = {
        id: nextId,
        theatre_id: theatre.id,
        movie_title: title,
        starts_at: iso(start),
      }
      shows.push(show)
      showById.set(show.id, show)
      generateSeats(show)
      return showSummary(show, at)
    },

    async saveMovieArtwork(movieId, form) {
      await tick()
      consumeFault('artwork')
      const movie = [...movies.values()].find((item) => item.id === Number(movieId))
      if (!movie) fail(404, 'movie_not_found', 'Movie not found.')
      const poster = partOf(form, 'poster')
      const banner = partOf(form, 'banner')
      if (!poster && !banner) {
        fail(400, 'invalid_artwork', 'Attach a poster or banner image.')
      }
      if (poster) movie.posterUrl = `/media/artwork/movie/${movie.id}/poster/fixture-${movie.id}.png`
      if (banner) movie.bannerUrl = `/media/artwork/movie/${movie.id}/banner/fixture-${movie.id}.png`
      return artworkResponse(movie)
    },

    async saveTheatreArtwork(theatreId, form) {
      await tick()
      consumeFault('artwork')
      const theatre = theatreById.get(Number(theatreId))
      if (!theatre) fail(404, 'theatre_not_found', 'Theatre not found.')
      const image = partOf(form, 'image')
      if (!image) fail(400, 'invalid_artwork', 'Attach a theatre image.')
      theatre.image_url = `/media/artwork/theatre/${theatre.id}/image/fixture-${theatre.id}.png`
      return {
        id: theatre.id,
        slug: theatre.slug,
        name: theatre.name,
        image_url: theatre.image_url,
      }
    },
  }
}
