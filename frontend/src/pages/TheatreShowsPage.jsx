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

  return (
    <div className="cs-page">
      <div className={styles.venueHeader}>
        <div className={styles.venueIntro}>
        <Link to="/" className={styles.backLink}>
          ← All theatres
        </Link>
        <h1>{data?.theatre.name ?? 'Shows'}</h1>
        <p className="cs-lede">
          Choose a showtime to see available seats.
        </p>
        </div>
        {data && <TheatrePhoto slug={data.theatre.slug} className={styles.venueHeaderPhoto} />}
      </div>

      {status === 'loading' && !data ? (
        <LoadingState label="Loading shows…" />
      ) : status === 'error' ? (
        <ErrorState title="Could not load this theatre" error={error} onRetry={retry} />
      ) : data.shows.length === 0 ? (
        <EmptyState title="No shows are scheduled yet">
          <p>An operator can add a show for this theatre from the operator panel.</p>
          <p style={{ marginTop: '0.75rem' }}>
            <Link to="/admin" className="cs-button cs-button--secondary cs-button--sm">
              Open operator panel
            </Link>
          </p>
        </EmptyState>
      ) : (
        <section aria-labelledby="shows-heading">
          <div className={styles.sectionHead}>
            <h2 id="shows-heading">Showtimes</h2>
            <span className="cs-muted cs-text-sm">
              {data.shows.length} {data.shows.length === 1 ? 'show' : 'shows'}
            </span>
          </div>
          <ul className={styles.showList}>
            {data.shows.map((show) => (
              <li key={show.id} className={`cs-card ${styles.showCard}`}>
                <div className={styles.showMain}>
                  <div className="cs-cluster">
                    <span
                      className={`cs-badge ${
                        show.is_bookable ? 'cs-badge--bookable' : 'cs-badge--closed'
                      }`}
                    >
                      {show.is_bookable ? 'Booking open' : 'Booking closed'}
                    </span>
                  </div>
                  <h3 className={styles.showTitle}>{show.movie_title}</h3>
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
                      <CinemaIcon name="clock" size={16} /> {formatTime(show.starts_at)} IST
                      <CinemaIcon name="arrow" size={15} />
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
      )}
    </div>
  )
}
