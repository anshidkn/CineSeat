import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Link, useParams } from 'react-router-dom'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import { useServerCountdown } from '../app/useServerCountdown.js'
import {
  bookingStatusLabel,
  canCancelBooking,
  effectiveBookingStatus,
  seatLabels,
  summarizeSeats,
} from '../lib/booking.js'
import { movieBackdrop } from '../lib/artwork.js'
import { normalizePhone } from '../lib/phone.js'
import { formatDateTimeWithZone } from '../lib/time.js'
import { CinemaIcon } from '../components/CinemaIcon.jsx'
import { Countdown } from '../components/Countdown.jsx'
import { Modal } from '../components/Modal.jsx'
import { ErrorState, LoadingState } from '../components/States.jsx'
import { StatusBanner } from '../components/StatusBanner.jsx'
import styles from './booking.module.css'

export default function BookingPage() {
  const { reference } = useParams()
  const api = useApi()

  const resource = useResource(() => api.getBooking(reference), [api, reference])
  const [booking, setBooking] = useState(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [confirmErrors, setConfirmErrors] = useState({})
  const [cancelPhone, setCancelPhone] = useState('')
  const [cancelErrors, setCancelErrors] = useState({})
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [pendingConfirm, setPendingConfirm] = useState(null)
  const [pendingCancel, setPendingCancel] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    if (resource.status === 'ready' && resource.data) setBooking(resource.data)
  }, [resource.status, resource.data])

  const countdown = useServerCountdown({
    expiresAt: booking?.expires_at,
    serverTime: booking?.server_time,
  })

  useDocumentTitle(booking ? `Booking ${booking.reference}` : 'Your booking')

  const status = booking ? effectiveBookingStatus(booking, countdown.serverNow) : 'unknown'
  const cancellable = booking ? canCancelBooking(booking, countdown.serverNow) : false
  const held = status === 'held'

  if (resource.status === 'loading' && !booking) {
    return (
      <div className="cs-page">
        <LoadingState label="Loading your booking…" />
      </div>
    )
  }

  if (resource.status === 'error' && !booking) {
    const notFound = resource.error?.status === 404
    return (
      <div className="cs-page">
        <ErrorState
          title={notFound ? 'Booking not found' : 'Could not load this booking'}
          error={resource.error}
          onRetry={notFound ? undefined : resource.retry}
        >
          {notFound ? (
            <Link to="/lookup" className="cs-button cs-button--secondary cs-button--sm">
              Find a booking by phone
            </Link>
          ) : null}
        </ErrorState>
      </div>
    )
  }

  if (!booking) return null

  function validateConfirm() {
    const next = {}
    const trimmedName = name.trim()
    if (trimmedName === '') next.name = 'Enter the name for the booking.'
    else if (trimmedName.length > 120) next.name = 'Use 120 characters or fewer for the name.'
    const normalized = normalizePhone(phone)
    if (!normalized) next.phone = 'Enter a valid phone number.'
    setConfirmErrors(next)
    return Object.keys(next).length === 0 ? { name: trimmedName, phone: normalized } : null
  }

  function openConfirm(event) {
    event?.preventDefault()
    const payload = validateConfirm()
    if (!payload) return
    setPendingConfirm(payload)
    setNotice(null)
    setConfirmOpen(true)
  }

  async function confirmBooking() {
    if (!pendingConfirm || confirming) return
    setConfirming(true)
    setConfirmErrors({})
    try {
      const result = await api.confirmBooking(booking.reference, pendingConfirm)
      setBooking(result)
      setConfirmOpen(false)
      setPendingConfirm(null)
      setPhone('')
      setNotice({
        tone: 'success',
        title: 'Booking confirmed',
        message: 'Keep the reference handy. You can cancel with your phone number before showtime.',
      })
    } catch (caught) {
      setConfirmOpen(false)
      if (caught.isExpired) {
        setNotice({
          tone: 'error',
          title: 'This hold has expired',
          message: caught.message,
        })
        resource.retry()
      } else if (caught.status === 400) {
        setConfirmErrors({
          [caught.code === 'invalid_phone' ? 'phone' : 'name']: caught.message,
        })
      } else if (caught.isConflict) {
        setNotice({ tone: 'warning', title: 'Could not confirm', message: caught.message })
        resource.retry()
      } else if (caught.isTransient) {
        setNotice({
          tone: 'error',
          title: 'Could not confirm',
          message: caught.message,
          retry: 'confirm',
        })
      } else {
        setNotice({ tone: 'error', title: 'Could not confirm', message: caught.message })
      }
    } finally {
      setConfirming(false)
    }
  }

  function openCancel(event) {
    event?.preventDefault()
    setNotice(null)
    if (held) {
      setCancelErrors({})
      setPendingCancel({})
      setCancelOpen(true)
      return
    }
    const normalized = normalizePhone(cancelPhone)
    if (!normalized) {
      setCancelErrors({ phone: 'Enter the phone number used for this booking.' })
      return
    }
    setCancelErrors({})
    setPendingCancel({ phone: normalized })
    setCancelOpen(true)
  }

  async function cancelBooking() {
    if (!pendingCancel || cancelling) return
    setCancelling(true)
    setCancelErrors({})
    try {
      const result = await api.cancelBooking(booking.reference, pendingCancel)
      setBooking(result)
      setCancelOpen(false)
      setPendingCancel(null)
      setCancelPhone('')
      setNotice({
        tone: 'success',
        title: held ? 'Hold cancelled' : 'Booking cancelled',
        message: 'The seats have been released and are available again.',
      })
    } catch (caught) {
      setCancelOpen(false)
      if (caught.isExpired) {
        setNotice({ tone: 'error', title: 'This hold has expired', message: caught.message })
        resource.retry()
      } else if (caught.status === 404) {
        setCancelErrors({ phone: caught.message })
      } else if (caught.status === 400) {
        setCancelErrors({ phone: caught.message })
      } else if (caught.isConflict) {
        setNotice({ tone: 'warning', title: 'Could not cancel', message: caught.message })
        resource.retry()
      } else if (caught.isTransient) {
        setNotice({
          tone: 'error',
          title: 'Could not cancel',
          message: caught.message,
          retry: 'cancel',
        })
      } else {
        setNotice({ tone: 'error', title: 'Could not cancel', message: caught.message })
      }
    } finally {
      setCancelling(false)
    }
  }

  const show = booking.show
  const seatSummary = summarizeSeats(booking.seats)
  const seatChipLabels = seatLabels(booking.seats)
  const retryAction =
    notice?.retry === 'confirm' ? (
      <button
        type="button"
        className="cs-button cs-button--secondary cs-button--sm"
        onClick={confirmBooking}
      >
        Retry confirmation
      </button>
    ) : notice?.retry === 'cancel' ? (
      <button
        type="button"
        className="cs-button cs-button--secondary cs-button--sm"
        onClick={cancelBooking}
      >
        Retry cancellation
      </button>
    ) : null

  return (
    <div className={`cs-page ${styles.bookingPage}`}>
      {status !== 'confirmed' && <div className={styles.headBand}>
        <div className={styles.pageBand}>
          <Link to="/" className={styles.backLink}>
            ← All theatres
          </Link>
          <h1>{held ? 'Confirm your seats' : show.movie_title}</h1>
          <p className={styles.bandLede}>
            {held ? 'Confirm with your name and phone number before the hold expires.' : show.theatre_name + ' · ' + formatDateTimeWithZone(show.starts_at)}
          </p>
        </div>
        <div className={styles.headSide}>
          <span className={`cs-badge cs-badge--${status}`}>{bookingStatusLabel(status)}</span>
          {held ? (
            <span className={styles.headCountdown}>
              <CinemaIcon name="clock" size={14} />
              <Countdown expiresAt={booking.expires_at} serverTime={booking.server_time} />
            </span>
          ) : null}
        </div>
      </div>}

      <div className={styles.noticeStack} aria-live="polite">
        {notice ? (
          <StatusBanner
            tone={notice.tone}
            title={notice.title}
            action={retryAction}
            onDismiss={() => setNotice(null)}
          >
            {notice.message}
          </StatusBanner>
        ) : null}
        {resource.error && booking ? (
          <StatusBanner tone="warning" title="Could not refresh this booking" action={null}>
            Showing the last known state.{' '}
            <button
              type="button"
              className="cs-button cs-button--ghost cs-button--sm"
              onClick={resource.retry}
            >
              Refresh
            </button>
          </StatusBanner>
        ) : null}
      </div>

      <div className={held || status === 'confirmed' ? styles.primaryColumn : styles.checkoutGrid}>
        <div className="cs-stack" style={{ '--stack-gap': '1.1rem' }}>
          {held ? (
            <section className="cs-card" aria-label="Confirmation details">
              <form className={styles.formCard} onSubmit={openConfirm} noValidate>
                <div className={styles.checkoutFields}>
                  <div className="cs-field">
                    <label className="cs-field__label" htmlFor="confirm-name">
                      Full name
                    </label>
                    <input
                      id="confirm-name"
                      className="cs-input"
                      required
                      name="name"
                      autoComplete="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      aria-invalid={confirmErrors.name ? 'true' : undefined}
                      aria-describedby={confirmErrors.name ? 'confirm-name-error' : undefined}
                    />
                    {confirmErrors.name ? (
                      <p className="cs-field__error" id="confirm-name-error">
                        {confirmErrors.name}
                      </p>
                    ) : null}
                  </div>

                  <div className="cs-field">
                    <label className="cs-field__label" htmlFor="confirm-phone">
                      Phone number
                    </label>
                    <input
                      required
                      id="confirm-phone"
                      className="cs-input"
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      aria-invalid={confirmErrors.phone ? 'true' : undefined}
                      aria-describedby={
                        confirmErrors.phone
                          ? 'confirm-phone-error confirm-phone-help'
                          : 'confirm-phone-help'
                      }
                    />
                    <p className="cs-field__help" id="confirm-phone-help">
                      Use a 10-digit Indian mobile or include a country code.
                    </p>
                    {confirmErrors.phone ? (
                      <p className="cs-field__error" id="confirm-phone-error">
                        {confirmErrors.phone}
                      </p>
                    ) : null}
                  </div>
                </div>

                <dl className={styles.selectionSummary}>
                  <div><dt>Your selection</dt><dd className={styles.seatChips}>
                    {seatChipLabels.map((label) => <span key={label} className={styles.seatChip}>{label}</span>)}
                  </dd></div>
                  <div><dt>Film</dt><dd>{show.movie_title}</dd></div>
                  <div><dt>Theatre</dt><dd>{show.theatre_name}</dd></div>
                  <div><dt>Showtime</dt><dd>{formatDateTimeWithZone(show.starts_at)}</dd></div>
                </dl>
                <div className={styles.checkoutActions}>
                  <button type="submit" className="cs-button cs-button--primary">
                    Review and confirm
                  </button>
                  <button
                    type="button"
                    className="cs-button cs-button--secondary"
                    onClick={openCancel}
                  >
                    Cancel hold
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          {status === 'confirmed' ? (
            <section aria-labelledby="confirmed-heading" className={styles.ticketSection}>
              <div className={styles.confirmedNotice}>
                <CinemaIcon name="check" size={22} />
                <div><h2 id="confirmed-heading">Booking confirmed</h2>
                  <p>{seatSummary} at {show.theatre_name}. Keep your booking reference handy.</p>
                </div>
              </div>
              <div className={styles.ticketPass}>
                <div className={styles.ticketMain}>
                  <img className={styles.ticketArt} src={show.poster_url || movieBackdrop(show)} alt="" />
                  <div className={styles.ticketDetails}>
                    <h1>{show.movie_title}</h1>
                    <p><CinemaIcon name="theatre" size={17} /> {show.theatre_name}</p>
                    <p><CinemaIcon name="calendar" size={17} /> {formatDateTimeWithZone(show.starts_at)}</p>
                    <p><CinemaIcon name="seat" size={17} /> {seatSummary}</p>
                  </div>
                </div>
                <div className={styles.ticketStub}>
                  <span className={styles.stubLabel}>Booking reference</span>
                  <strong className={styles.stubRef}>{booking.reference}</strong>
                  <QRCodeSVG value={booking.reference} aria-label="Booking reference QR code" marginSize={4} level="M" size={136} />
                </div>
              </div>
              <div className={styles.ticketActions}>
                <Link to="/" className="cs-button cs-button--primary">Book another show <CinemaIcon name="arrow" size={16} /></Link>
                <Link to="/lookup" className="cs-button cs-button--secondary"><CinemaIcon name="search" size={16} /> Look up this booking</Link>
              </div>
            </section>
          ) : null}

          {status === 'confirmed' && cancellable ? (
            <section className={`cs-card ${styles.cancelPanel}`} aria-labelledby="cancel-heading">
              <div className="cs-stack" style={{ '--stack-gap': '0.25rem' }}>
                <p className="cs-eyebrow">Manage booking</p>
                <h2 id="cancel-heading">Cancel this booking</h2>
                <p className="cs-muted cs-text-sm">
                  Cancelling releases all seats and cannot be undone. Enter the phone number used at
                  confirmation to prove this booking is yours.
                </p>
              </div>
              <form className={styles.cancelFormRow} onSubmit={openCancel} noValidate>
                <div className={`cs-field ${styles.cancelPhoneField}`}>
                  <label className="cs-field__label" htmlFor="cancel-phone">
                    Phone number on the booking
                  </label>
                  <input
                    id="cancel-phone"
                    className="cs-input"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={cancelPhone}
                    onChange={(event) => setCancelPhone(event.target.value)}
                    aria-invalid={cancelErrors.phone ? 'true' : undefined}
                    aria-describedby={cancelErrors.phone ? 'cancel-phone-error' : undefined}
                  />
                  {cancelErrors.phone ? (
                    <p className="cs-field__error" id="cancel-phone-error">
                      {cancelErrors.phone}
                    </p>
                  ) : null}
                </div>
                <button type="submit" className="cs-button cs-button--danger">
                  Cancel booking
                </button>
              </form>
            </section>
          ) : null}

          {status === 'confirmed' && !cancellable ? (
            <section className="cs-card" aria-labelledby="cancel-closed-heading">
              <h2 id="cancel-closed-heading">Cancellation closed</h2>
              <p className="cs-muted cs-text-sm">
                This booking can no longer be cancelled because the show has started.
              </p>
            </section>
          ) : null}

          {status === 'expired' ? (
            <section className={`cs-card ${styles.dangerPanel}`} aria-labelledby="expired-heading">
              <p className="cs-eyebrow">Hold expired</p>
              <h2 id="expired-heading">Your seats were released</h2>
              <p className="cs-text-sm">
                The five-minute hold ended before confirmation. You can choose seats again.
              </p>
              <div className="cs-cluster">
                <Link
                  to={`/shows/${show.id}`}
                  className="cs-button cs-button--primary cs-button--sm"
                >
                  Choose seats again
                </Link>
                <Link to="/lookup" className="cs-button cs-button--secondary cs-button--sm">
                  Find a booking
                </Link>
              </div>
            </section>
          ) : null}

          {status === 'cancelled' ? (
            <section className="cs-card" aria-labelledby="cancelled-heading">
              <h2 id="cancelled-heading">This booking is cancelled</h2>
              <p className="cs-text-sm">
                The seats were released
                {booking.cancelled_at ? ` ${formatDateTimeWithZone(booking.cancelled_at)}` : ''}.
              </p>
              <div className="cs-cluster">
                <Link
                  to={`/shows/${show.id}`}
                  className="cs-button cs-button--primary cs-button--sm"
                >
                  Book this show again
                </Link>
                <Link to="/lookup" className="cs-button cs-button--secondary cs-button--sm">
                  Find another booking
                </Link>
              </div>
            </section>
          ) : null}
        </div>

        {!held && status !== 'confirmed' && <aside className={styles.sidebar}>
          <div className={`cs-card ${styles.summaryCard}`}>
            <div className={styles.summaryHead}>
              <h2 className={styles.summaryTitle}>Booking summary</h2>
              <span className={styles.reference}>{booking.reference}</span>
            </div>
            <dl className="cs-details">
              <dt>Film</dt>
              <dd>{show.movie_title}</dd>
              <dt>Theatre</dt>
              <dd>{show.theatre_name}</dd>
              <dt>Starts</dt>
              <dd>{formatDateTimeWithZone(show.starts_at)}</dd>
              <dt>Status</dt>
              <dd>{bookingStatusLabel(status)}</dd>
            </dl>
            <div className="cs-stack" style={{ '--stack-gap': '0.3rem' }}>
              <p className="cs-muted cs-text-sm">Seats</p>
              <div className={styles.seatChips}>
                {seatChipLabels.map((label) => (
                  <span key={label} className={styles.seatChip}>
                    {label}
                  </span>
                ))}
              </div>
            </div>

            <hr className="cs-divider" />
            <h3>Timeline</h3>
            <ul className={styles.timeline}>
              {booking.expires_at ? (
                <li className={styles.timelineItem}>
                  <span className={styles.timelineLabel}>
                    {held ? 'Hold ends' : 'Hold ended'}
                  </span>
                  <span className={styles.timelineValue}>
                    {formatDateTimeWithZone(booking.expires_at)}
                  </span>
                </li>
              ) : null}
              {booking.confirmed_at ? (
                <li className={styles.timelineItem}>
                  <span className={styles.timelineLabel}>Confirmed</span>
                  <span className={styles.timelineValue}>
                    {formatDateTimeWithZone(booking.confirmed_at)}
                  </span>
                </li>
              ) : null}
              {booking.cancelled_at ? (
                <li className={styles.timelineItem}>
                  <span className={styles.timelineLabel}>Cancelled</span>
                  <span className={styles.timelineValue}>
                    {formatDateTimeWithZone(booking.cancelled_at)}
                  </span>
                </li>
              ) : null}
            </ul>
          </div>
        </aside>}
      </div>

      <Modal
        open={confirmOpen}
        title="Confirm this booking?"
        onClose={() => setConfirmOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="cs-button cs-button--secondary"
              onClick={() => setConfirmOpen(false)}
            >
              Keep editing
            </button>
            <button
              type="button"
              className="cs-button cs-button--primary"
              onClick={confirmBooking}
              disabled={confirming}
            >
              {confirming ? 'Confirming…' : 'Confirm booking'}
            </button>
          </>
        }
      >
        <p>
          {seatSummary} · {show.theatre_name}
        </p>
        <p className="cs-muted cs-text-sm">
          {pendingConfirm?.name} · {pendingConfirm?.phone}
        </p>
        <p className="cs-text-sm">
          Confirmation is final. You can still cancel before showtime using this phone number.
        </p>
      </Modal>

      <Modal
        open={cancelOpen}
        tone="danger"
        title={held ? 'Cancel this hold?' : 'Cancel this booking?'}
        onClose={() => setCancelOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="cs-button cs-button--secondary"
              onClick={() => setCancelOpen(false)}
            >
              {held ? 'Keep hold' : 'Keep booking'}
            </button>
            <button
              type="button"
              className="cs-button cs-button--danger"
              onClick={cancelBooking}
              disabled={cancelling}
            >
              {cancelling ? 'Cancelling…' : held ? 'Cancel hold' : 'Cancel booking'}
            </button>
          </>
        }
      >
        <p>
          {seatSummary} will be released immediately and cannot be re-held automatically.
        </p>
      </Modal>
    </div>
  )
}
