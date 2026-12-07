import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import { MAX_SEATS_PER_BOOKING } from '../config.js'
import { describeSeatCount, summarizeSeats } from '../lib/booking.js'
import { createRequestId } from '../lib/id.js'
import { formatDate, formatDateTimeWithZone, formatTime } from '../lib/time.js'
import { TheatrePhoto } from '../components/TheatrePhoto.jsx'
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
  const [otherShowtimes, setOtherShowtimes] = useState([])
  const attemptRef = useRef(null)

  const { status, data, error, retry, refreshing } = useResource(async () => {
    const [show, map] = await Promise.all([api.getShow(showId), api.getSeatMap(showId)])
    return { show, map }
  }, [api, showId])

  useDocumentTitle(data?.show?.movie_title ?? 'Choose seats')

  // The theatre's other real showtimes for the same film, listed beside the
  // seat map. Fetch failures are silent — the card simply omits the list.
  useEffect(() => {
    const show = data?.show
    if (!show?.theatre_id) return undefined
    let cancelled = false
    api
      .listShows(show.theatre_id)
      .then((shows) => {
        if (cancelled) return
        setOtherShowtimes(
          (Array.isArray(shows) ? shows : [])
            .filter((candidate) => show.movie_id ? candidate.movie_id === show.movie_id : candidate.movie_title === show.movie_title)
            .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at))),
        )
      })
      .catch(() => {
        if (!cancelled) setOtherShowtimes([])
      })
    return () => {
      cancelled = true
    }
  }, [api, data?.show?.theatre_id, data?.show?.id, data?.show?.movie_id, data?.show?.movie_title])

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
      <div className={styles.pageBand}>
        <p className={styles.crumbs}>
          <Link to="/">Home</Link> / <Link to={backTo}>{show.theatre_name}</Link>
        </p>
        <h1>Choose your seats</h1>
        <p className={styles.bandLede}>
          {show.movie_title} · {formatDateTimeWithZone(show.starts_at)} — hold seats free for
          five minutes while you confirm.
        </p>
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
        className={styles.workspace}
        aria-busy={refreshing || checking ? 'true' : 'false'}
      >
        <section className={styles.contextCol} aria-labelledby="show-context-heading">
          <div className={`cs-card ${styles.contextCard}`}>
            <Link to={backTo} className={styles.contextBack}>
              <span className={styles.contextBackIcon} aria-hidden="true">
                <CinemaIcon name="arrow" size={15} />
              </span>
              {theatreSlug ? 'Back to showtimes' : 'All theatres'}
            </Link>
            <h2 id="show-context-heading" className={styles.contextTitle}>
              {show.theatre_name}
            </h2>
            <dl className={styles.contextFacts}>
              <div>
                <dt>Film</dt>
                <dd>{show.movie_title}</dd>
              </div>
              <div>
                <dt>Showtime</dt>
                <dd>{formatDateTimeWithZone(show.starts_at)}</dd>
              </div>
            </dl>

            {otherShowtimes.length > 0 ? (
              <div className={styles.otherShowtimes}>
                <p className={styles.otherTitle}>Showtimes for this film</p>
                <ul className={styles.showtimeList}>
                  {otherShowtimes.map((candidate) => {
                    const timeLabel = `${formatTime(candidate.starts_at)} IST`
                    if (candidate.id === show.id) {
                      return (
                        <li key={candidate.id}>
                          <span className={`${styles.showtimePill} ${styles.showtimeCurrent}`}>
                            <CinemaIcon name="check" size={13} />
                            {timeLabel}
                          </span>
                        </li>
                      )
                    }
                    if (candidate.is_bookable) {
                      return (
                        <li key={candidate.id}>
                          <Link
                            to={`/shows/${candidate.id}`}
                            state={{ theatreSlug }}
                            className={styles.showtimePill}
                            aria-label={`Choose seats for ${formatDate(candidate.starts_at)} ${timeLabel}`}
                          >
                            {timeLabel}
                          </Link>
                        </li>
                      )
                    }
                    return (
                      <li key={candidate.id}>
                        <span
                          className={`${styles.showtimePill} ${styles.showtimeClosed}`}
                          title="Holds close five minutes before showtime"
                        >
                          {timeLabel}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : null}
            <TheatrePhoto slug={theatreSlug} imageUrl={show.theatre_image_url} className={styles.contextImage} />
          </div>
        </section>

        <section className={styles.seatCol} aria-labelledby="seat-map-title">
          <div className={`cs-card ${styles.seatCardV2}`}>
            <div className={styles.seatCardHead}>
              <h2 id="seat-map-title">Seat map</h2>
              <span className={styles.seatCount}>
                {availableCount} of {map.seats.length} open
              </span>
            </div>
            <p className={styles.seatHint}>
              Pick up to {MAX_SEATS} seats. Scroll sideways to see every seat in the row.
            </p>
            <SeatMap
              seats={map.seats}
              selectedIds={selected}
              onToggle={handleToggle}
              disabled={!isBookable || checking}
              label={`${show.movie_title} seat map`}
            />
            <SeatLegend />
          </div>
        </section>

        <aside className={styles.summaryCol} aria-labelledby="summary-heading">
          <div className={`cs-card ${styles.summaryRail}`}>
            <h2 id="summary-heading" className={styles.railTitle}>
              Booking summary
            </h2>

            <dl className={styles.railFacts}>
              <div>
                <dt>Film</dt>
                <dd>{show.movie_title}</dd>
              </div>
              <div>
                <dt>Theatre</dt>
                <dd>{show.theatre_name}</dd>
              </div>
              <div>
                <dt>Showtime</dt>
                <dd>{formatDateTimeWithZone(show.starts_at)}</dd>
              </div>
            </dl>

            <div className={styles.railSeats}>
              <div className={styles.railSeatsHead}>
                <span className={styles.railSeatsLabel}>Seats</span>
                <span className={styles.railSeatsCount}>
                  {selectedSeats.length}/{MAX_SEATS}
                </span>
              </div>
              {selectedSeats.length === 0 ? (
                <p className={styles.railEmpty}>
                  Select seats from the map — unavailable seats are on hold or booked.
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
              {limitNotice ? <p className="cs-field__error">{limitNotice}</p> : null}
            </div>

            <p className="cs-visually-hidden" role="status" aria-live="polite">
              {selectedSeats.length === 0
                ? 'No seats selected'
                : `${describeSeatCount(selectedSeats.length)} selected: ${summarizeSeats(
                    selectedSeats,
                  )}`}
            </p>

            <div className={styles.railActions}>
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
                    : 'Hold seats for 5 minutes'}
              </button>
              <Link
                to={backTo}
                className="cs-button cs-button--secondary cs-button--block cs-button--sm"
              >
                Back to showtimes
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
