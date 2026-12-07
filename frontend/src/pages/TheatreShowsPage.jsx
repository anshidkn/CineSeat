import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import { ApiError } from '../api/client.js'
import { EmptyState, ErrorState, LoadingState } from '../components/States.jsx'
import { TheatrePhoto } from '../components/TheatrePhoto.jsx'
import { CinemaIcon } from '../components/CinemaIcon.jsx'
import { formatDate, formatTime } from '../lib/time.js'
import styles from './pages.module.css'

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

  const groupedByDate = useMemo(() => {
    if (!data?.shows) return []
    const groups = new Map()
    for (const show of data.shows) {
      const dateKey = formatDate(show.starts_at) || 'Upcoming'
      if (!groups.has(dateKey)) groups.set(dateKey, [])
      groups.get(dateKey).push(show)
    }
    return [...groups.entries()]
  }, [data?.shows])

  const openCount = useMemo(
    () => (data?.shows ?? []).filter((show) => show.is_bookable).length,
    [data?.shows],
  )

  return (
    <div className="cs-page">
      <div className={styles.venueHeader}>
        <div className={styles.venueIntro}>
          <Link to="/" className={styles.backLink}>
            ← All theatres
          </Link>
          <h1>{data?.theatre.name ?? 'Shows'}</h1>
          <p className="cs-lede">Choose a showtime to inspect the seating layout and hold seats.</p>
          {data && data.shows.length > 0 ? (
            <div className="cs-cluster">
              <span className={styles.countChip}>
                <CinemaIcon name="calendar" size={14} />
                {data.shows.length} {data.shows.length === 1 ? 'showtime' : 'showtimes'}
              </span>
              <span className={styles.countChip}>
                <CinemaIcon name="ticket" size={14} />
                {openCount} open for booking
              </span>
            </div>
          ) : null}
        </div>
        {data && <TheatrePhoto slug={data.theatre.slug} className={styles.venueHeaderPhoto} />}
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

          <div className={styles.dateGroups}>
            {groupedByDate.map(([dateLabel, dateShows]) => (
              <section key={dateLabel} className={styles.dateGroup} aria-label={dateLabel}>
                <div className={styles.dateGroupHead}>
                  <span className={styles.dateBadge}>
                    <CinemaIcon name="calendar" size={14} />
                    {dateLabel}
                  </span>
                  <span className="cs-muted cs-text-sm">
                    {dateShows.length} {dateShows.length === 1 ? 'show' : 'shows'}
                  </span>
                </div>

                <ul className={styles.showList}>
                  {dateShows.map((show) => (
                    <li key={show.id} className={`cs-card cs-card--flat ${styles.showCard}`}>
                      <div className={styles.showMain}>
                        <div className="cs-cluster">
                          <h3 className={styles.showTitle}>{show.movie_title}</h3>
                          <span
                            className={`cs-badge ${
                              show.is_bookable ? 'cs-badge--bookable' : 'cs-badge--closed'
                            }`}
                          >
                            {show.is_bookable ? 'Booking open' : 'Booking closed'}
                          </span>
                        </div>
                        <div className={styles.showMeta}>
                          <span>{formatDate(show.starts_at)}</span>
                          {!show.is_bookable && <span>{formatTime(show.starts_at)} IST</span>}
                        </div>
                      </div>
                      <div className={styles.showActions}>
                        {show.is_bookable ? (
                          <Link
                            to={`/shows/${show.id}`}
                            state={{ theatreSlug: data.theatre.slug }}
                            className={styles.timePill}
                            aria-label={`Choose seats for ${show.movie_title}`}
                          >
                            <CinemaIcon name="clock" size={15} />
                            <span>{formatTime(show.starts_at)} IST</span>
                            <CinemaIcon name="arrow" size={14} />
                          </Link>
                        ) : (
                          <span className="cs-muted cs-text-sm">
                            Holds close 5 minutes before showtime
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
