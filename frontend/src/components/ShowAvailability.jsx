import { useState } from 'react'

import { useApi } from '../app/ApiContext.jsx'
import { useResource } from '../app/useResource.js'
import { formatDateTimeWithZone } from '../lib/time.js'
import { CinemaIcon } from './CinemaIcon.jsx'
import { SeatMap, SeatLegend } from './SeatMap.jsx'
import { ErrorState, LoadingState } from './States.jsx'
import styles from '../pages/pages.module.css'

function ShowSeats({ show }) {
  const api = useApi()
  const { data, error, retry, refreshing } = useResource(() => api.getSeatMap(show.id), [api, show.id])

  if (error) return <ErrorState title="Could not load seat availability" error={error} onRetry={retry} />
  if (!data) return <LoadingState label="Loading seat availability…" />

  const availableCount = data.seats.filter((seat) => seat.status === 'available').length

  return (
    <div className={styles.availabilityBody}>
      <div className={styles.availabilityMetaBar}>
        <span className={styles.availabilityStat} role="status">
          <CinemaIcon name="seat" size={15} />
          <span>
            {availableCount} of {data.seats.length} seats available
          </span>
        </span>
        <button
          type="button"
          className="cs-button cs-button--secondary cs-button--sm"
          onClick={retry}
          disabled={refreshing}
        >
          <CinemaIcon name="refresh" size={14} />
          {refreshing ? 'Refreshing…' : 'Refresh availability'}
        </button>
      </div>
      <SeatMap seats={data.seats} readOnly label={`${show.movie_title} availability`} />
      <SeatLegend readOnly />
    </div>
  )
}

export function ShowAvailability({ shows }) {
  const [value, setValue] = useState('')
  const show = shows.find((candidate) => String(candidate.id) === value) ?? shows[0]

  return (
    <section
      id="availability"
      aria-labelledby="availability-heading"
      className={`cs-card ${styles.availability}`}
    >
      <div className={styles.availabilityHead}>
        <div className="cs-stack" style={{ '--stack-gap': '0.12rem' }}>
          <p className="cs-eyebrow">Live inventory</p>
          <h2 id="availability-heading">Seat availability</h2>
        </div>
        {show ? (
          <span
            className={`cs-badge ${
              show.is_bookable ? 'cs-badge--bookable' : 'cs-badge--closed'
            }`}
          >
            {show.is_bookable ? 'Bookable' : 'Closed'}
          </span>
        ) : null}
      </div>

      {show ? (
        <>
          <label className="cs-field">
            <span className="cs-field__label">Show to inspect</span>
            <select
              className="cs-select"
              value={show.id}
              onChange={(event) => setValue(event.target.value)}
            >
              {shows.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.movie_title} · {item.theatre_name} · {formatDateTimeWithZone(item.starts_at)}
                </option>
              ))}
            </select>
          </label>
          <ShowSeats key={show.id} show={show} />
        </>
      ) : (
        <p className="cs-muted cs-text-sm">Availability appears here when a show is scheduled.</p>
      )}
    </section>
  )
}
