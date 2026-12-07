import { Link } from 'react-router-dom'

import { useDocumentTitle } from '../app/useDocumentTitle.js'
import { CinemaIcon } from '../components/CinemaIcon.jsx'

export default function NotFoundPage() {
  useDocumentTitle('Page not found')

  return (
    <div className="cs-page">
      <div className="cs-state cs-state--center">
        <span className="cs-state__emblem" aria-hidden="true">
          <CinemaIcon name="film" size={22} />
        </span>
        <p className="cs-eyebrow">404</p>
        <p className="cs-state__title">Page not found</p>
        <p className="cs-state__body">
          The page you asked for does not exist. Check the address or start again from the theatres
          list.
        </p>
        <div className="cs-cluster">
          <Link to="/" className="cs-button cs-button--primary">
            Back to theatres
          </Link>
          <Link to="/lookup" className="cs-button cs-button--secondary">
            Find a booking
          </Link>
        </div>
      </div>
    </div>
  )
}
