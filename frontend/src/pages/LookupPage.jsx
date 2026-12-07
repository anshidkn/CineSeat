import { useState } from 'react'
import { Link } from 'react-router-dom'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { bookingStatusLabel, seatLabels, summarizeSeats } from '../lib/booking.js'
import { normalizePhone } from '../lib/phone.js'
import { formatDateTimeWithZone } from '../lib/time.js'
import { CinemaIcon } from '../components/CinemaIcon.jsx'
import { EmptyState, ErrorState, LoadingState } from '../components/States.jsx'
import styles from './booking.module.css'

export default function LookupPage() {
  useDocumentTitle('Find a booking')
  const api = useApi()

  const [phone, setPhone] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [status, setStatus] = useState('idle')
  const [results, setResults] = useState([])
  const [error, setError] = useState(null)
  const [submittedPhone, setSubmittedPhone] = useState('')

  async function runLookup(normalized) {
    setStatus('loading')
    setError(null)
    setSubmittedPhone(normalized)
    try {
      const bookings = await api.lookupBookings(normalized)
      setResults(bookings)
      setStatus('ready')
    } catch (caught) {
      setError(caught)
      setStatus('error')
    }
  }

  function onSubmit(event) {
    event.preventDefault()
    const normalized = normalizePhone(phone)
    if (!normalized) {
      setFieldError('Enter a valid phone number. Ten-digit Indian numbers are accepted.')
      return
    }
    setFieldError('')
    runLookup(normalized)
  }

  return (
    <div className={`cs-page ${styles.lookupPage}`}>
      <div className={styles.pageBand}>
        <p className={styles.crumbs}>Bookings / Lookup</p>
        <h1>Find a booking</h1>
        <p className={styles.bandLede}>
          Use the phone number from your confirmation to find confirmed and cancelled bookings.
        </p>
      </div>

      <section className="cs-card" aria-labelledby="lookup-heading">
        <h2 id="lookup-heading" className="cs-visually-hidden">
          Look up by phone
        </h2>
        <form className={styles.lookupForm} onSubmit={onSubmit} noValidate>
          <div className={`cs-field ${styles.lookupField}`}>
            <label className="cs-field__label" htmlFor="lookup-phone">
              Phone number
            </label>
            <input
              id="lookup-phone"
              className="cs-input"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="98765 43210"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              aria-invalid={fieldError ? 'true' : undefined}
              aria-describedby={
                fieldError ? 'lookup-phone-error lookup-phone-help' : 'lookup-phone-help'
              }
            />
            <p className="cs-field__help" id="lookup-phone-help">
              Plain ten-digit Indian numbers are accepted as +91. Include a country code for other
              numbers.
            </p>
            {fieldError ? (
              <p className="cs-field__error" id="lookup-phone-error">
                {fieldError}
              </p>
            ) : null}
          </div>
          <button
            type="submit"
            className={`cs-button cs-button--primary ${styles.lookupSubmit}`}
            disabled={status === 'loading'}
          >
            <CinemaIcon name="search" size={16} />
            {status === 'loading' ? 'Searching…' : 'Find bookings'}
          </button>
        </form>
      </section>

      <section aria-labelledby="results-heading" className="cs-stack">
        <div className="cs-cluster cs-cluster--between">
          <h2 id="results-heading">Results</h2>
          {status === 'ready' ? (
            <p className="cs-muted cs-text-sm" role="status" aria-live="polite">
              {results.length === 0
                ? 'No bookings found'
                : `${results.length} booking${results.length === 1 ? '' : 's'} found`}
            </p>
          ) : null}
        </div>

        {status === 'idle' ? (
          <EmptyState title="Search with your phone number" icon="search">
            <p>Results appear here after you search. Your number is never shown in the results.</p>
          </EmptyState>
        ) : null}

        {status === 'loading' ? <LoadingState label="Looking up bookings…" /> : null}

        {status === 'error' ? (
          <ErrorState
            title="Could not look up bookings"
            error={error}
            onRetry={() => runLookup(submittedPhone)}
          />
        ) : null}

        {status === 'ready' && results.length === 0 ? (
          <EmptyState title="No bookings for that number" icon="ticket">
            <p>
              Check the number used at confirmation. If you held seats but never confirmed, the hold
              will not appear here.
            </p>
          </EmptyState>
        ) : null}

        {status === 'ready' && results.length > 0 ? (
          <ul className={styles.resultList} aria-label="Booking results">
            {results.map((booking) => (
              <li key={booking.reference} className={`cs-card cs-card--flat ${styles.resultCard}`}>
                <div className={styles.resultMain}>
                  <div className="cs-cluster">
                    <span className={`cs-badge cs-badge--${booking.status}`}>
                      {bookingStatusLabel(booking.status)}
                    </span>
                    <span className={styles.reference}>{booking.reference}</span>
                  </div>
                  <h3 className={styles.resultTitle}>{booking.show.movie_title}</h3>
                  <div className={styles.resultMeta}>
                    <span>{booking.show.theatre_name}</span>
                    <span>{formatDateTimeWithZone(booking.show.starts_at)}</span>
                  </div>
                  <div className={styles.seatChips}>
                    {seatLabels(booking.seats).map((label) => (
                      <span key={label} className={styles.seatChip}>
                        {label}
                      </span>
                    ))}
                  </div>
                  {booking.cancelled_at ? (
                    <p className="cs-text-sm cs-muted">
                      Cancelled {formatDateTimeWithZone(booking.cancelled_at)}
                    </p>
                  ) : booking.confirmed_at ? (
                    <p className="cs-text-sm cs-muted">
                      Confirmed {formatDateTimeWithZone(booking.confirmed_at)}
                    </p>
                  ) : null}
                </div>
                <div className={styles.resultActions}>
                  <Link
                    to={`/bookings/${encodeURIComponent(booking.reference)}`}
                    className="cs-button cs-button--secondary cs-button--sm"
                    aria-label={`View booking ${booking.reference}`}
                  >
                    View booking
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  )
}
