import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import { MAX_SEATS_PER_BOOKING } from '../config.js'
import { describeSeatCount, summarizeSeats } from '../lib/booking.js'
import { createRequestId } from '../lib/id.js'
import { formatDateTimeWithZone } from '../lib/time.js'
import { CinemaIcon } from '../components/CinemaIcon.jsx'
import { ErrorState, LoadingState } from '../components/States.jsx'
import { StatusBanner } from '../components/StatusBanner.jsx'
import { SeatLegend, SeatMap } from '../components/SeatMap.jsx'
import styles from './pages.module.css'

const MAX_SEATS = MAX_SEATS_PER_BOOKING

export default function SeatMapPage() {
  const { showId } = useParams()
  const api = useApi()
  const navigate = useNavigate()
  const location = useLocation()
  const theatreSlug = location.state?.theatreSlug

  const [selected, setSelected] = useState(() => new Set())
  const [notice, setNotice] = useState(null)
  const [limitNotice, setLimitNotice] = useState('')
  const [checking, setChecking] = useState(false)
  const attemptRef = useRef(null)

  const { status, data, error, retry, refreshing } = useResource(async () => {
    const [show, map] = await Promise.all([api.getShow(showId), api.getSeatMap(showId)])
    return { show, map }
  }, [api, showId])

  useDocumentTitle(data?.show?.movie_title ?? 'Choose seats')

  const seats = data?.map?.seats
  const seatById = useMemo(() => new Map((seats ?? []).map((seat) => [seat.id, seat])), [seats])
  const seatLabelById = useMemo(
    () => new Map((seats ?? []).map((seat) => [seat.id, seat.label])),
    [seats],
  )

  useEffect(() => {
    if (!seats) return
    const available = new Set(
      seats.filter((seat) => seat.status === 'available').map((seat) => seat.id),
    )
    setSelected((previous) => {
      let changed = false
      const next = new Set()
      for (const id of previous) {
        if (available.has(id)) next.add(id)
        else changed = true
      }
      return changed ? next : previous
    })
  }, [seats])

  const selectedSeats = useMemo(
    () =>
      [...selected]
        .map((id) => seatById.get(id))
        .filter(Boolean)
        .sort((a, b) => a.row - b.row || a.column - b.column),
    [selected, seatById],
  )

  const backTo = theatreSlug ? `/theatres/${encodeURIComponent(theatreSlug)}` : '/'

  function handleToggle(seat) {
    if (checking) return
    setNotice(null)
    setLimitNotice('')
    attemptRef.current = null
    const next = new Set(selected)
    if (next.has(seat.id)) {
      next.delete(seat.id)
    } else if (next.size >= MAX_SEATS) {
      setLimitNotice(`You can hold up to ${MAX_SEATS} seats in one booking.`)
      return
    } else {
      next.add(seat.id)
    }
    setSelected(next)
  }

  async function holdSeats() {
    if (!data || checking) return
    const seatIds = [...selected].sort((a, b) => a - b)
    if (seatIds.length === 0) return

    const signature = seatIds.join(',')
    let attempt = attemptRef.current
    if (!attempt || attempt.signature !== signature) {
      attempt = { requestId: createRequestId(), signature }
      attemptRef.current = attempt
    }

    setChecking(true)
    setNotice(null)
    try {
      const booking = await api.createHold(showId, { seatIds, requestId: attempt.requestId })
      navigate(`/bookings/${encodeURIComponent(booking.reference)}`)
    } catch (caught) {
      if (caught.isSeatConflict) {
        const takenLabels = caught.seatIds.map((id) => seatLabelById.get(id) ?? `#${id}`)
        const remaining = selectedSeats.filter((seat) => !caught.seatIds.includes(seat.id))
        const takenCopy = `${takenLabels.join(', ')} ${
          takenLabels.length === 1 ? 'is' : 'are'
        } no longer available.`
        const remainingCopy =
          remaining.length > 0
            ? ` ${summarizeSeats(remaining)} ${
                remaining.length === 1 ? 'is' : 'are'
              } still selected.`
            : ' Choose another seat to continue.'
        setNotice({
          tone: 'warning',
          title: 'Some seats were taken first',
          message: `${takenCopy}${remainingCopy}`,
        })
        attemptRef.current = null
        retry()
      } else if (caught.isTransient) {
        setNotice({
          tone: 'error',
          title: 'Could not hold your seats',
          message: caught.message,
          retry: true,
        })
      } else if (caught.isExpired) {
        setNotice({ tone: 'error', title: 'That hold expired', message: caught.message })
        attemptRef.current = null
      } else {
        setNotice({ tone: 'error', title: 'Could not hold your seats', message: caught.message })
        attemptRef.current = null
      }
    } finally {
      setChecking(false)
    }
  }

  if (status === 'loading' && !data) {
    return (
      <div className="cs-page">
        <LoadingState label="Loading seats…" />
      </div>
    )
  }

  if (status === 'error' && !data) {
    return (
      <div className="cs-page">
        <ErrorState title="Could not load this show" error={error} onRetry={retry} />
      </div>
    )
  }

  if (!data) return null

  const { show, map } = data
  const isBookable = map.is_bookable
  const availableCount = map.seats.filter((seat) => seat.status === 'available').length

  return (
    <div className="cs-page">
      <div className={styles.bookingHead}>
        <div className="cs-stack" style={{ '--stack-gap': '0.3rem' }}>
          <Link to={backTo} className={styles.backLink}>
            ← {theatreSlug ? 'Back to shows' : 'All theatres'}
          </Link>
          <p className="cs-eyebrow">{show.theatre_name}</p>
          <h1>{show.movie_title}</h1>
        </div>
        <div className={styles.showContextChips}>
          <span className={styles.dateTag}>
            <CinemaIcon name="clock" size={14} />
            {formatDateTimeWithZone(show.starts_at)}
          </span>
          <span className={`cs-badge ${isBookable ? 'cs-badge--bookable' : 'cs-badge--closed'}`}>
            {isBookable ? `${availableCount} of ${map.seats.length} open` : 'Booking closed'}
          </span>
        </div>
      </div>

      <div className={styles.noticeStack}>
        {notice ? (
          <StatusBanner
            tone={notice.tone}
            title={notice.title}
            onDismiss={() => setNotice(null)}
            action={
              notice.retry ? (
                <button
                  type="button"
                  className="cs-button cs-button--secondary cs-button--sm"
                  onClick={holdSeats}
                >
                  Retry hold
                </button>
              ) : null
            }
          >
            {notice.message}
          </StatusBanner>
        ) : null}
        {!isBookable ? (
          <StatusBanner tone="warning" title="Booking is closed for this show">
            Holds need at least five minutes before showtime.{' '}
            <Link to={backTo}>Choose another show</Link>.
          </StatusBanner>
        ) : null}
        {refreshing ? (
          <p className="cs-muted cs-text-sm" role="status">
            Refreshing seat availability…
          </p>
        ) : null}
      </div>

      <div
        className={styles.seatLayout}
        aria-busy={refreshing || checking ? 'true' : 'false'}
      >
        <section className={`cs-card ${styles.seatCard}`} aria-labelledby="seat-map-title">
          <div className={styles.sectionHead}>
            <h2 id="seat-map-title">Choose your seats</h2>
            <span className="cs-muted cs-text-sm">
              Up to {MAX_SEATS} seats per hold
            </span>
          </div>
          <p className={styles.seatHint}>Scroll sideways to see every seat in the row.</p>
          <SeatMap
            seats={map.seats}
            selectedIds={selected}
            onToggle={handleToggle}
            disabled={!isBookable || checking}
            label={`${show.movie_title} seat map`}
          />
          <SeatLegend />
        </section>

        <aside className={styles.sidebar}>
          <div className={`cs-card ${styles.summaryCard}`}>
            <div className="cs-cluster cs-cluster--between">
              <h2 style={{ fontSize: '1.25rem' }}>Your selection</h2>
              <span className="cs-badge cs-badge--bookable" aria-hidden="true">
                {selectedSeats.length}/{MAX_SEATS}
              </span>
            </div>

            {selectedSeats.length === 0 ? (
              <p className="cs-muted cs-text-sm">
                Pick up to {MAX_SEATS} seats from the map. Unavailable seats are marked as on hold
                or booked.
              </p>
            ) : (
              <ul className={styles.selectionList} aria-label="Selected seats">
                {selectedSeats.map((seat) => (
                  <li key={seat.id} className={styles.selectionChip}>
                    {seat.label}
                  </li>
                ))}
              </ul>
            )}

            <p className="cs-visually-hidden" role="status" aria-live="polite">
              {selectedSeats.length === 0
                ? 'No seats selected'
                : `${describeSeatCount(selectedSeats.length)} selected: ${summarizeSeats(
                    selectedSeats,
                  )}`}
            </p>

            {limitNotice ? <p className="cs-field__error">{limitNotice}</p> : null}

            <dl className={styles.ticketDetails}>
              <dt>Film</dt>
              <dd>{show.movie_title}</dd>
              <dt>Theatre</dt>
              <dd>{show.theatre_name}</dd>
              <dt>Showtime</dt>
              <dd>{formatDateTimeWithZone(show.starts_at)}</dd>
            </dl>

            <div className={styles.summaryActions}>
              <button
                type="button"
                className="cs-button cs-button--primary cs-button--block"
                onClick={holdSeats}
                disabled={!isBookable || selectedSeats.length === 0 || checking}
              >
                {checking
                  ? 'Holding seats…'
                  : selectedSeats.length === 0
                    ? 'Select seats to continue'
                    : `Hold ${describeSeatCount(selectedSeats.length)} for 5 minutes`}
              </button>

              {selectedSeats.length > 0 && !checking ? (
                <button
                  type="button"
                  className="cs-button cs-button--ghost cs-button--block cs-button--sm"
                  onClick={() => {
                    setSelected(new Set())
                    setNotice(null)
                    setLimitNotice('')
                    attemptRef.current = null
                  }}
                >
                  Clear selection
                </button>
              ) : null}
            </div>

            <hr className="cs-divider" />
            <p className="cs-text-sm cs-muted">
              Confirm your seats within five minutes of placing a hold.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
