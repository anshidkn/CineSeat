/**
 * A theatre's real seat layout (rows × seats per row) is derived from its
 * seats — the API lists theatres without layout, so we read it from any of
 * the theatre's real seat maps. Never invented, never mocked.
 */

export function layoutFromSeats(seats) {
  if (!Array.isArray(seats) || seats.length === 0) return null
  let rows = 0
  let columns = 0
  for (const seat of seats) {
    if (!Number.isInteger(seat?.row) || !Number.isInteger(seat?.column)) return null
    if (seat.row < 1 || seat.column < 1) return null
    rows = Math.max(rows, seat.row)
    columns = Math.max(columns, seat.column)
  }
  return { rows, columns }
}

export function describeLayout(layout) {
  if (!layout || !Number.isInteger(layout.rows) || !Number.isInteger(layout.columns)) return ''
  const rows = `${layout.rows} ${layout.rows === 1 ? 'row' : 'rows'}`
  const columns = `${layout.columns} ${layout.columns === 1 ? 'seat' : 'seats'} per row`
  return `${rows} · ${columns}`
}

/**
 * Derive the layout for one theatre from its earliest show's real seat map.
 * Resolves to null when the theatre has no shows or the map is unavailable.
 */
export async function fetchTheatreLayout(api, theatreId) {
  const shows = await api.listShows(theatreId)
  const first = Array.isArray(shows) ? shows[0] : null
  if (!first) return null
  const map = await api.getSeatMap(first.id)
  return layoutFromSeats(map?.seats)
}
