import { Link } from 'react-router-dom'

import { useDocumentTitle } from '../app/useDocumentTitle.js'

export default function NotFoundPage() {
  useDocumentTitle('Page not found')

  return (
    <div className="cs-page">
      <div className="cs-state cs-state--center">
        <p className="cs-eyebrow">404</p>
        <p className="cs-state__title">Page not found</p>
        <p className="cs-state__body">
          The page you asked for does not exist. Check the address or start again from the theatres
          list.
        </p>
        <Link to="/" className="cs-button cs-button--primary">
          Back to theatres
        </Link>
      </div>
    </div>
  )
}
