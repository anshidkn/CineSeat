import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { ApiError } from '../api/client.js'
import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import { CinemaIcon } from '../components/CinemaIcon.jsx'
import { EmptyState, ErrorState, LoadingState } from '../components/States.jsx'
import { movieBackdrop } from '../lib/artwork.js'
import { describeLayout, fetchTheatreLayout } from '../lib/theatreLayout.js'
import { formatDateLong, formatTime, parseInstant } from '../lib/time.js'
import styles from './theatreShows.module.css'

function groupSchedule(shows) {
  const dates = new Map()
  for (const show of [...shows].sort((a, b) => parseInstant(a.starts_at) - parseInstant(b.starts_at))) {
    const date = formatDateLong(show.starts_at)
    if (!dates.has(date)) dates.set(date, new Map())
    const movies = dates.get(date)
    const key = show.movie_id ?? show.movie_title
    if (!movies.has(key)) movies.set(key, [])
    movies.get(key).push(show)
  }
  return dates
}

export default function TheatreShowsPage() {
  const { slug } = useParams()
  const api = useApi()
  const { status, data, error, retry } = useResource(async () => {
    const theatres = await api.listTheatres()
    const theatre = theatres.find((item) => item.slug === slug)
    if (!theatre) throw new ApiError({ status: 404, code: 'theatre_not_found', message: 'That theatre could not be found.' })
    return { theatre, shows: await api.listShows(theatre.id) }
  }, [api, slug])
  useDocumentTitle(data?.theatre.name ?? 'Shows')
  const theatreId = data?.theatre.id
  const [layout, setLayout] = useState(null)
  useEffect(() => {
    let current = true
    setLayout(null)
    if (theatreId) fetchTheatreLayout(api, theatreId).then((value) => {
      if (current) setLayout(value)
    }).catch(() => {})
    return () => { current = false }
  }, [api, theatreId])

  if (status === 'loading' && !data) return <LoadingState label="Loading shows…" />
  if (status === 'error') return <ErrorState title="Could not load this theatre" error={error} onRetry={retry} />
  const { theatre, shows } = data
  return (
    <div className="cs-page">
      <header className={styles.pageBand}>
        <p><Link to="/">Home</Link> / {theatre.name}</p>
        <h1>Showtimes at {theatre.name}</h1>
        <p>Choose a movie and pick a showtime. Hold seats for five minutes while you book.</p>
        <div className="cs-cluster">
          {layout && <span className={styles.countChip}><CinemaIcon name="seat" size={15} />{describeLayout(layout)}</span>}
          <span className={styles.countChip}><CinemaIcon name="calendar" size={15} />{shows.length} {shows.length === 1 ? 'showtime' : 'showtimes'}</span>
        </div>
      </header>
      {shows.length === 0 ? (
        <EmptyState title="No shows are scheduled yet" icon="calendar">
          <Link to="/admin">Open operator panel</Link>
        </EmptyState>
      ) : (
        <section className="cs-stack" aria-label="Showtimes">
          <p className={styles.zone}>All times in IST</p>
          {Array.from(groupSchedule(shows), ([date, movies]) => (
            <section key={date} className={styles.day} aria-label={date}>
              <h2>{date}</h2>
              {Array.from(movies, ([id, screenings]) => (
                <article key={id} className={styles.filmCard}>
                  <div className={styles.filmBand}>
                    <img src={movieBackdrop(screenings[0])} alt="" />
                    <h3>{screenings[0].movie_title}</h3>
                  </div>
                  <ul className={styles.showPills} aria-label="Screening times">
                    {screenings.map((show) => (
                      <li key={show.id}>
                        {show.is_bookable ? (
                          <Link to={`/shows/${show.id}`} state={{ theatreSlug: slug }}
                            aria-label={`Choose seats for ${show.movie_title}, ${date}, ${formatTime(show.starts_at)}`}>
                            {formatTime(show.starts_at)}
                          </Link>
                        ) : (
                          <span title="Holds close 5 minutes before showtime">{formatTime(show.starts_at)} · Closed</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </section>
          ))}
        </section>
      )}
    </div>
  )
}
