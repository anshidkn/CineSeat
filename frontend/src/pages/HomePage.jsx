import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import { EmptyState, ErrorState, LoadingState } from '../components/States.jsx'
import { CinemaIcon } from '../components/CinemaIcon.jsx'
import { TheatrePhoto } from '../components/TheatrePhoto.jsx'
import { describeLayout, fetchTheatreLayout } from '../lib/theatreLayout.js'
import styles from './pages.module.css'

export default function HomePage() {
  useDocumentTitle('Book a seat')
  const api = useApi()
  const { status, data, error, retry } = useResource(() => api.listTheatres(), [api])

  // Real layout meta per theatre, derived from each venue's own seat map.
  // Theatres list without layout, so this reads it from the earliest show.
  const [layouts, setLayouts] = useState({})

  useEffect(() => {
    if (!Array.isArray(data) || data.length === 0) return undefined
    let cancelled = false
    Promise.allSettled(
      data.map(async (theatre) => {
        try {
          const layout = await fetchTheatreLayout(api, theatre.id)
          return [theatre.id, layout]
        } catch {
          return [theatre.id, null]
        }
      }),
    ).then((results) => {
      if (cancelled) return
      const next = {}
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) next[result.value[0]] = result.value[1]
      }
      setLayouts(next)
    })
    return () => {
      cancelled = true
    }
  }, [api, data])

  return (
    <div className="cs-page">
      <header className={styles.hero}>
        <h1><em>Book Your</em><br />Movie Experience</h1>
        <p>Find theatres, check showtimes, choose your seats,<br className={styles.heroBreak} /> and book in seconds.</p>
        <a className="cs-button cs-button--primary" href="#theatres">
          <CinemaIcon name="search" size={18} /> Find a theatre
        </a>
      </header>
      <div id="theatres" className={styles.theatreAnchor}>

      {status === 'loading' && !data ? (
        <LoadingState label="Loading theatres…" />
      ) : status === 'error' ? (
        <ErrorState title="Could not load theatres" error={error} onRetry={retry} />
      ) : data.length === 0 ? (
        <EmptyState title="No theatres are open yet" icon="theatre">
          <p>An operator can add the first show from the operator panel.</p>
        </EmptyState>
      ) : (
        <section className={styles.theatrePanel} aria-labelledby="theatres-heading">
          <div className={styles.panelHead}>
            <h2 id="theatres-heading">Theatres Near You</h2>
            {Array.isArray(data) ? (
              <span className={styles.panelMeta}>
                {data.length} {data.length === 1 ? 'theatre' : 'theatres'}
              </span>
            ) : null}
          </div>

          <ul className={styles.venueList}>
            {data.map((theatre) => {
              const layout = layouts[theatre.id]
              return (
                <li key={theatre.id}>
                  <Link
                    to={`/theatres/${encodeURIComponent(theatre.slug)}`}
                    className={styles.venueRow}
                    aria-label={`View shows at ${theatre.name}`}
                  >
                    <TheatrePhoto slug={theatre.slug} imageUrl={theatre.image_url} className={styles.venueThumb} />
                    <span className={styles.venueCopy}>
                      <h3 className={styles.venueName}>{theatre.name}</h3>
                      {layout ? (
                        <span className={styles.venueMetaText}>{describeLayout(layout)}</span>
                      ) : null}
                    </span>
                    <span className={styles.venueChevron} aria-hidden="true">
                      <CinemaIcon name="arrow" size={16} />
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      </div>
    </div>
  )
}
