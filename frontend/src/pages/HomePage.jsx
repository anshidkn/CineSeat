import { Link } from 'react-router-dom'

import { useApi } from '../app/ApiContext.jsx'
import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { useResource } from '../app/useResource.js'
import { EmptyState, ErrorState, LoadingState } from '../components/States.jsx'
import styles from './pages.module.css'

export default function HomePage() {
  useDocumentTitle('Book a seat')
  const api = useApi()
  const { status, data, error, retry } = useResource(() => api.listTheatres(), [api])

  return (
    <div className="cs-page">
      <section className={styles.hero} aria-labelledby="hero-heading">
        <div className={styles.heroCopy}>
          <p className="cs-eyebrow">Cinema ticketing · local demo</p>
          <h1 id="hero-heading" className={styles.heroTitle}>
            Pick a theatre. Choose a seat. Watch the film.
          </h1>
          <p className="cs-lede">
            Hold your seats for five minutes while you confirm, then find every booking later with
            the phone number you used. Times are always shown in Asia/Kolkata.
          </p>
        </div>
        <div className={styles.heroActions}>
          <a href="#theatres-heading" className="cs-button cs-button--primary">
            Browse theatres
          </a>
          <Link to="/lookup" className="cs-button cs-button--secondary">
            Find an existing booking
          </Link>
        </div>
        <ul className={styles.heroPills} aria-label="Booking rules">
          <li className={styles.heroPill}>Up to 8 seats per booking</li>
          <li className={styles.heroPill}>Holds last 5 minutes</li>
          <li className={styles.heroPill}>Pay at the cinema</li>
        </ul>
      </section>

      <section aria-labelledby="theatres-heading">
        <div className={styles.sectionHead}>
          <div className="cs-stack" style={{ '--stack-gap': '0.2rem' }}>
            <h2 id="theatres-heading">Theatres</h2>
            <p className="cs-muted cs-text-sm">Each theatre has one fixed hall and its own layout.</p>
          </div>
          <Link to="/lookup" className="cs-button cs-button--ghost cs-button--sm">
            Find a booking
          </Link>
        </div>

        {status === 'loading' && !data ? (
          <LoadingState label="Loading theatres…" />
        ) : status === 'error' ? (
          <ErrorState title="Could not load theatres" error={error} onRetry={retry} />
        ) : data.length === 0 ? (
          <EmptyState title="No theatres are open yet">
            <p>An operator can add the first show from the operator panel.</p>
          </EmptyState>
        ) : (
          <ul className="cs-card-grid" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {data.map((theatre) => (
              <li key={theatre.id} className="cs-card">
                <div className="cs-stack" style={{ '--stack-gap': '0.35rem' }}>
                  <p className="cs-eyebrow">Theatre</p>
                  <h3>{theatre.name}</h3>
                  <p className="cs-muted cs-text-sm">
                    One fixed hall · choose a showtime to see live seat availability.
                  </p>
                </div>
                <div style={{ marginTop: '1rem' }}>
                  <Link
                    to={`/theatres/${encodeURIComponent(theatre.slug)}`}
                    className="cs-button cs-button--secondary cs-button--sm"
                    aria-label={`View shows at ${theatre.name}`}
                  >
                    View shows
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
