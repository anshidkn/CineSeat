import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import { ApiError } from '../api/client.js'
import { assignBackdrops } from '../art/backdrops.js'
import { EmptyState, ErrorState, LoadingState } from '../components/States.jsx'
import { CinemaIcon } from '../components/CinemaIcon.jsx'
import { describeLayout, fetchTheatreLayout } from '../lib/theatreLayout.js'
import { formatDate, formatTime, parseInstant } from '../lib/time.js'
import styles from './theatreShows.module.css'

/** Group a theatre's real shows into one card per film, earliest showtime first. */
function groupByFilm(shows) {
  const groups = new Map()
  for (const show of shows) {
    const title = show.movie_title
    if (!groups.has(title)) groups.set(title, [])
    groups.get(title).push(show)
  }
  return [...groups.entries()].map(([title, filmShows]) => {
    const sorted = [...filmShows].sort((a, b) => {
      const left = parseInstant(a.starts_at)
      const right = parseInstant(b.starts_at)
      if (Number.isNaN(left) || Number.isNaN(right)) return 0
      return left - right
    })
    const distinctDates = new Set(sorted.map((show) => formatDate(show.starts_at)))
    return {
      title,
      shows: sorted,
      // Keep every pill honest: add the date only when the film spans several.
      withDate: distinctDates.size > 1,
      hasClosed: sorted.some((show) => !show.is_bookable),
    }
  })
}

export default function TheatreShowsPage() {
  const { slug } = useParams()
  useDocumentTitle('Shows')
  const api = useApi()

  const { status, data, error, retry } = useResource(async () => {
    const theatres = await api.listTheatres()
    const theatre = theatres.find((candidate) => candidate.slug === slug)
    if (!theatre) {
      throw new ApiError({
        status: 404,
        code: 'theatre_not_found',
        message: 'That theatre could not be found.',
      })
    }
    const shows = await api.listShows(theatre.id)
    return { theatre, shows }
  }, [api, slug])

  const films = useMemo(() => groupByFilm(data?.shows ?? []), [data?.shows])
  // Collision-free: every film on the page gets its own motif, by title hash.
  const backdrops = useMemo(
    () => assignBackdrops(films.map((film) => film.title)),
    [films],
  )
  const openCount = useMemo(
    () => (data?.shows ?? []).filter((show) => show.is_bookable).length,
    [data?.shows],
  )

  // Real layout meta (rows x columns) for the slim header band, as on the home page.
  const [layout, setLayout] = useState(null)
  useEffect(() => {
    if (!data?.theatre) return undefined
    let cancelled = false
    fetchTheatreLayout(api, data.theatre.id)
      .then((result) => {
        if (!cancelled) setLayout(result)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [api, data?.theatre])

  return (
    <div className="cs-page">
      <div className={styles.pageBand}>
        <Link to="/" className={styles.backLink}>
          ← All theatres
        </Link>
        <h1>{data?.theatre.name ?? 'Shows'}</h1>
        <p className={styles.bandLede}>
          {layout
            ? `${describeLayout(layout)} · pick a showtime to see the seating and hold seats for five minutes.`
            : 'Pick a showtime to see the seating and hold seats for five minutes.'}
        </p>
        {data && data.shows.length > 0 ? (
          <div className="cs-cluster">
            <span className={styles.countChip}>
              <CinemaIcon name="ticket" size={14} />
              {openCount} open for booking
            </span>
            <span className={styles.countChip}>
              <CinemaIcon name="calendar" size={14} />
              {data.shows.length} {data.shows.length === 1 ? 'showtime' : 'showtimes'}
            </span>
          </div>
        ) : null}
      </div>

      {status === 'loading' && !data ? (
        <LoadingState label="Loading shows…" />
      ) : status === 'error' ? (
        <ErrorState title="Could not load this theatre" error={error} onRetry={retry} />
      ) : data.shows.length === 0 ? (
        <EmptyState title="No shows are scheduled yet" icon="calendar">
          <p>An operator can add a show for this theatre from the operator panel.</p>
          <p style={{ marginTop: '0.65rem' }}>
            <Link to="/admin" className="cs-button cs-button--secondary cs-button--sm">
              Open operator panel
            </Link>
          </p>
        </EmptyState>
      ) : (
        <section aria-labelledby="shows-heading" className="cs-stack">
          <div className={styles.sectionHead}>
            <h2 id="shows-heading">Showtimes</h2>
            <span className="cs-muted cs-text-sm">Times shown in IST</span>
          </div>

          <ul className={styles.filmList}>
            {films.map((film) => (
              <li key={film.title} className={styles.filmCard}>
                <div
                  className={styles.filmBand}
                  // Quoted url(): the inlined data URI contains single quotes,
                  // which an unquoted CSS url() token cannot hold.
                  style={{ backgroundImage: `url("${backdrops.get(film.title)}")` }}
                >
                  <h3 className={styles.filmTitle}>{film.title}</h3>
                </div>
                <div className={styles.filmBody}>
                  <ul className={styles.showPills}>
                    {film.shows.map((show) => {
                      const time = film.withDate
                        ? `${formatDate(show.starts_at)} · ${formatTime(show.starts_at)} IST`
                        : `${formatTime(show.starts_at)} IST`
                      return (
                        <li key={show.id}>
                          {show.is_bookable ? (
                            <Link
                              to={`/shows/${show.id}`}
                              state={{ theatreSlug: data.theatre.slug }}
                              className={styles.showPill}
                              aria-label={`Choose seats for ${show.movie_title}`}
                            >
                              <CinemaIcon name="clock" size={14} />
                              <span>{time}</span>
                            </Link>
                          ) : (
                            <span
                              className={`${styles.showPill} ${styles.showPillClosed}`}
                              title="Holds close 5 minutes before showtime"
                            >
                              <CinemaIcon name="clock" size={14} />
                              <span>{time}</span>
                              <span className={styles.closedTag}>Closed</span>
                            </span>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  {film.hasClosed ? (
                    <p className={styles.closedNote}>Holds close 5 minutes before showtime.</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
