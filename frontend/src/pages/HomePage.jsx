import { Link } from 'react-router-dom'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import { EmptyState, ErrorState, LoadingState } from '../components/States.jsx'
import { CinemaIcon } from '../components/CinemaIcon.jsx'
import { TheatrePhoto } from '../components/TheatrePhoto.jsx'
import styles from './pages.module.css'

export default function HomePage() {
  useDocumentTitle('Book a seat')
  const api = useApi()
  const { status, data, error, retry } = useResource(() => api.listTheatres(), [api])

  return (
    <div className="cs-page">
      <section className={styles.hero} aria-labelledby="hero-heading">
        <div className={styles.heroCopy}>
          <p className="cs-eyebrow">CineSeat · Cinema booking</p>
          <h1 id="hero-heading" className={styles.heroTitle}>
            A night at <em>the cinema.</em>
          </h1>
          <p className="cs-lede">
            Pick a theatre, choose your showtime, and hold seats for five minutes while you confirm.
          </p>
          <div className={styles.heroActions}>
            <a href="#theatres-heading" className="cs-button cs-button--primary">
              Browse theatres <CinemaIcon name="arrow" size={16} />
            </a>
            <Link to="/lookup" className="cs-button cs-button--secondary">
              <CinemaIcon name="search" size={16} />
              Find an existing booking
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="theatres-heading">
        <div className={styles.sectionHead}>
          <div className="cs-stack" style={{ '--stack-gap': '0.15rem' }}>
            <h2 id="theatres-heading">Theatres</h2>
            <p className="cs-muted cs-text-sm">Choose a venue to see its showtimes.</p>
          </div>
          {Array.isArray(data) && data.length > 0 ? (
            <span className={styles.countChip}>
              <CinemaIcon name="theatre" size={14} />
              {data.length} {data.length === 1 ? 'venue' : 'venues'}
            </span>
          ) : null}
        </div>

        {status === 'loading' && !data ? (
          <LoadingState label="Loading theatres…" />
        ) : status === 'error' ? (
          <ErrorState title="Could not load theatres" error={error} onRetry={retry} />
        ) : data.length === 0 ? (
          <EmptyState title="No theatres are open yet" icon="theatre">
            <p>An operator can add the first show from the operator panel.</p>
          </EmptyState>
        ) : (
          <ul className={styles.venueGrid}>
            {data.map((theatre) => (
              <li key={theatre.id}>
                <Link
                  to={`/theatres/${encodeURIComponent(theatre.slug)}`}
                  className={styles.venueCard}
                  aria-label={`View shows at ${theatre.name}`}
                >
                  <div className={styles.venueMedia}>
                    <TheatrePhoto slug={theatre.slug} className={styles.venuePhoto} />
                  </div>
                  <div className={styles.venueBody}>
                    <div className={styles.venueMeta}>
                      <h3>{theatre.name}</h3>
                      <span className={styles.venueActionLabel}>View shows &amp; seat map</span>
                    </div>
                    <span className={styles.venueArrow} aria-hidden="true">
                      <CinemaIcon name="arrow" size={16} />
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
