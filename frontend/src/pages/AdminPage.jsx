import { useEffect, useState } from 'react'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import {
  formatDateTimeWithZone,
  fromKolkataInputValue,
  parseInstant,
  toKolkataInputValue,
} from '../lib/time.js'
import { CinemaIcon } from '../components/CinemaIcon.jsx'
import { EmptyState, ErrorState, LoadingState } from '../components/States.jsx'
import { StatusBanner } from '../components/StatusBanner.jsx'
import { TheatrePhoto } from '../components/TheatrePhoto.jsx'
import { ArtworkEditor } from '../components/ArtworkEditor.jsx'
import { ShowAvailability } from '../components/ShowAvailability.jsx'
import styles from './pages.module.css'

export default function AdminPage() {
  useDocumentTitle('Operator · Shows')
  const api = useApi()

  const resource = useResource(async () => {
    const [theatres, shows] = await Promise.all([api.listTheatres(), api.listOperatorShows()])
    return { theatres, shows }
  }, [api])

  const [artTarget, setArtTarget] = useState(null)
  const [theatreImages, setTheatreImages] = useState({})
  const [shows, setShows] = useState([])
  const [theatreId, setTheatreId] = useState('')
  const [movieTitle, setMovieTitle] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (resource.status === 'ready' && resource.data) setShows(resource.data.shows)
  }, [resource.status, resource.data])

  const theatres = resource.data?.theatres ?? []

  useEffect(() => {
    if (!theatreId && theatres.length > 0) setTheatreId(String(theatres[0].id))
  }, [theatres, theatreId])

  const artMovie = artTarget?.kind === 'movie' && shows.find((show) => show.movie_id === artTarget.id)
  const artVenue = artTarget?.kind === 'theatre' && theatres.find((item) => item.id === artTarget.id)
  useEffect(() => {
    if (artTarget) document.getElementById('artwork')?.focus()
  }, [artTarget])

  function updateArtwork(result) {
    if (artTarget.kind === 'movie') {
      setShows((previous) => previous.map((show) => show.movie_id === result.id
        ? { ...show, poster_url: result.poster_url, banner_url: result.banner_url } : show))
    } else {
      setTheatreImages((previous) => ({ ...previous, [result.id]: result.image_url }))
    }
  }

  const minStart = toKolkataInputValue(Date.now())
  const bookableCount = shows.filter((show) => show.is_bookable).length

  async function onSubmit(event) {
    event.preventDefault()
    const next = {}
    if (!theatreId) next.theatreId = 'Choose a theatre.'
    if (movieTitle.trim() === '') next.movieTitle = 'Enter a movie title.'
    if (movieTitle.trim().length > 200) {
      next.movieTitle = 'Use 200 characters or fewer for the movie title.'
    }
    const startsAtIso = fromKolkataInputValue(startsAt)
    if (!startsAtIso) next.startsAt = 'Choose a valid date and time.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSubmitting(true)
    setNotice(null)
    try {
      const created = await api.createOperatorShow({
        theatreId: Number(theatreId),
        movieTitle: movieTitle.trim(),
        startsAt: startsAtIso,
      })
      setShows((previous) =>
        [...previous, created].sort(
          (a, b) => parseInstant(a.starts_at) - parseInstant(b.starts_at),
        ),
      )
      setNotice({
        tone: 'success',
        title: 'Show created',
        message: `${created.movie_title} at ${created.theatre_name} on ${formatDateTimeWithZone(
          created.starts_at,
        )}. Seat inventory is ready.`,
      })
      if (created.movie_id) setArtTarget({ kind: 'movie', id: created.movie_id })
      setMovieTitle('')
      setStartsAt('')
    } catch (caught) {
      if (
        caught.code === 'show_conflict' ||
        caught.code === 'invalid_starts_at' ||
        caught.code === 'starts_at_in_past'
      ) {
        setErrors({ startsAt: caught.message })
      } else if (caught.code === 'invalid_title') {
        setErrors({ movieTitle: caught.message })
      } else if (caught.status === 404) {
        setErrors({ theatreId: caught.message })
      } else if (caught.isTransient) {
        setNotice({
          tone: 'error',
          title: 'Could not create the show',
          message: caught.message,
          retry: true,
        })
      } else {
        setNotice({ tone: 'error', title: 'Could not create the show', message: caught.message })
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (resource.status === 'loading' && !resource.data) {
    return (
      <div className="cs-page">
        <LoadingState label="Loading operator data…" />
      </div>
    )
  }

  if (resource.status === 'error' && !resource.data) {
    return (
      <div className="cs-page">
        <ErrorState
          title="Could not load the operator panel"
          error={resource.error}
          onRetry={resource.retry}
        />
      </div>
    )
  }

  return (
    <div className={`cs-page ${styles.operatorPage}`}>
      <header id="dashboard" className={styles.operatorHead}>
        <div className="cs-stack" style={{ '--stack-gap': '0.18rem' }}>
          <h1>Dashboard</h1>
          <p className="cs-muted cs-text-sm">
            Inspect live seat maps, manage scheduled screenings, and add new showtimes.
          </p>
        </div>
        <div className={styles.operatorMetrics}>
          <span className={styles.metricPill}>
            <CinemaIcon name="theatre" size={14} />
            <strong>{theatres.length}</strong> {theatres.length === 1 ? 'theatre' : 'theatres'}
          </span>
          <span className={styles.metricPill}>
            <CinemaIcon name="calendar" size={14} />
            <strong>{shows.length}</strong> upcoming
          </span>
          <span className={styles.metricPill}>
            <CinemaIcon name="ticket" size={14} />
            <strong>{bookableCount}</strong> bookable
          </span>
        </div>
      </header>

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
                  onClick={() => {
                    const form = document.getElementById('operator-show-form')
                    form?.requestSubmit()
                  }}
                >
                  Retry create
                </button>
              ) : null
            }
          >
            {notice.message}
          </StatusBanner>
        ) : null}
        {resource.error && resource.data ? (
          <StatusBanner tone="warning" title="Could not refresh shows">
            The list may be stale.{' '}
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

      {(artMovie || artVenue) && (
        <ArtworkEditor key={artTarget.kind + artTarget.id} movie={artMovie}
          theatre={artVenue && { ...artVenue, image_url: theatreImages[artVenue.id] ?? artVenue.image_url }}
          onSaved={updateArtwork} onClose={() => setArtTarget(null)} />
      )}
      <div className={styles.adminGrid}>
        <ShowAvailability shows={shows} />

        <section
          id="schedule"
          className={`cs-card ${styles.schedule}`}
          aria-labelledby="operator-shows-heading"
        >
          <div className={styles.sectionHead}>
            <h2 id="operator-shows-heading">Scheduled</h2>
            <span className="cs-muted cs-text-sm">
              {shows.length} upcoming {shows.length === 1 ? 'show' : 'shows'}
            </span>
          </div>

          {shows.length === 0 ? (
            <EmptyState title="No upcoming shows yet" icon="calendar">
              <p>Use the form to create the first show. Past shows are not listed here.</p>
            </EmptyState>
          ) : (
            <div className="cs-table-wrap">
              <table className={`cs-table ${styles.scheduleTable}`}>
                <caption className="cs-visually-hidden">Upcoming shows</caption>
                <colgroup>
                  <col style={{ width: '30%' }} />
                  <col style={{ width: '22%' }} />
                  <col style={{ width: '24%' }} />
                  <col style={{ width: '24%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Film</th>
                    <th scope="col">Theatre</th>
                    <th scope="col">Starts</th>
                    <th scope="col">Booking</th>
                  </tr>
                </thead>
                <tbody>
                  {shows.map((show) => (
                    <tr key={show.id}>
                      <td data-label="Film" className={styles.tableFilm}>
                        {show.movie_title}
                        {show.movie_id && <button type="button" className={styles.editArt}
                          aria-label={`Edit movie artwork for ${show.movie_title}`}
                          onClick={() => setArtTarget({ kind: 'movie', id: show.movie_id })}>Edit artwork</button>}
                      </td>
                      <td data-label="Theatre">{show.theatre_name}</td>
                      <td data-label="Starts">{formatDateTimeWithZone(show.starts_at)}</td>
                      <td data-label="Booking">
                        <span
                          className={`cs-badge ${
                            show.is_bookable ? 'cs-badge--bookable' : 'cs-badge--closed'
                          }`}
                        >
                          {show.is_bookable ? 'Bookable' : 'Closed'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside
          id="create-show"
          className={`cs-card ${styles.adminForm}`}
          aria-labelledby="create-show-heading"
        >
          <div className="cs-stack" style={{ '--stack-gap': '0.2rem' }}>
            <h2 id="create-show-heading" style={{ fontSize: '1.22rem' }}>
              Create a show
            </h2>
            <p className="cs-muted cs-text-sm">Create the show, then add optional movie artwork.</p>
          </div>

          <form id="operator-show-form" className={styles.formCard} onSubmit={onSubmit} noValidate>
            <div className="cs-field">
              <label className="cs-field__label" htmlFor="show-theatre">
                Theatre
              </label>
              <select
                id="show-theatre"
                className="cs-select"
                value={theatreId}
                onChange={(event) => setTheatreId(event.target.value)}
                aria-invalid={errors.theatreId ? 'true' : undefined}
                aria-describedby={errors.theatreId ? 'show-theatre-error' : undefined}
              >
                {theatres.map((theatre) => (
                  <option key={theatre.id} value={theatre.id}>
                    {theatre.name}
                  </option>
                ))}
              </select>
              {errors.theatreId ? (
                <p className="cs-field__error" id="show-theatre-error">
                  {errors.theatreId}
                </p>
              ) : null}
            </div>

            <div className="cs-field">
              <label className="cs-field__label" htmlFor="show-title">
                Movie title
              </label>
              <input
                id="show-title"
                className="cs-input"
                value={movieTitle}
                onChange={(event) => setMovieTitle(event.target.value)}
                maxLength={200}
                aria-invalid={errors.movieTitle ? 'true' : undefined}
                aria-describedby={errors.movieTitle ? 'show-title-error' : undefined}
              />
              {errors.movieTitle ? (
                <p className="cs-field__error" id="show-title-error">
                  {errors.movieTitle}
                </p>
              ) : null}
            </div>

            <div className="cs-field">
              <label className="cs-field__label" htmlFor="show-start">
                Starts at (IST)
              </label>
              <input
                id="show-start"
                className="cs-input"
                type="datetime-local"
                value={startsAt}
                min={minStart}
                onChange={(event) => setStartsAt(event.target.value)}
                aria-invalid={errors.startsAt ? 'true' : undefined}
                aria-describedby={errors.startsAt ? 'show-start-error' : 'show-start-help'}
              />
              <p className="cs-field__help" id="show-start-help">
                Enter the local time in Asia/Kolkata.
              </p>
              {errors.startsAt ? (
                <p className="cs-field__error" id="show-start-error">
                  {errors.startsAt}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              className="cs-button cs-button--primary cs-button--block"
              disabled={submitting}
            >
              <CinemaIcon name="add" size={16} />
              {submitting ? 'Creating show…' : 'Create show'}
            </button>
          </form>
        </aside>

        <section
          id="theatres"
          className={`cs-card ${styles.operatorTheatresPanel}`}
          aria-labelledby="operator-theatres-heading"
        >
          <div className={styles.sectionHead}>
            <h2 id="operator-theatres-heading" style={{ fontSize: '1.15rem' }}>
              Theatres
            </h2>
            <span className="cs-muted cs-text-sm">{theatres.length} venues</span>
          </div>
          <ul className={styles.operatorVenues}>
            {theatres.map((theatre) => {
              const count = shows.filter((show) => show.theatre_id === theatre.id).length
              return (
                <li key={theatre.id}>
                  <TheatrePhoto imageUrl={theatreImages[theatre.id] ?? theatre.image_url} slug={theatre.slug} className={styles.operatorPhoto} />
                  <div className={styles.operatorVenueInfo}>
                    <h3>{theatre.name}</h3>
                    <p className="cs-muted cs-text-sm">
                      {count} scheduled {count === 1 ? 'show' : 'shows'}
                    </p>
                    <button type="button" className={styles.editArt} aria-label={`Edit theatre image for ${theatre.name}`}
                      onClick={() => setArtTarget({ kind: 'theatre', id: theatre.id })}>Edit theatre image</button>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </div>
  )
}
