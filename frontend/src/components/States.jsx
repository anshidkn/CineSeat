import { CinemaIcon } from './CinemaIcon.jsx'

export function LoadingState({ label = 'Loading…' }) {
  return (
    <div className="cs-state cs-state--center" role="status" aria-live="polite">
      <span className="cs-state__emblem" aria-hidden="true">
        <span className="cs-spinner" />
      </span>
      <p className="cs-text-sm cs-muted">{label}</p>
    </div>
  )
}

export function EmptyState({ title, children, action, icon = 'ticket' }) {
  return (
    <div className="cs-state cs-state--center">
      <span className="cs-state__emblem" aria-hidden="true">
        <CinemaIcon name={icon} size={20} />
      </span>
      {title ? <p className="cs-state__title">{title}</p> : null}
      {children ? <div className="cs-state__body">{children}</div> : null}
      {action}
    </div>
  )
}

export function ErrorState({
  title = 'Something went wrong',
  error,
  onRetry,
  retryLabel = 'Try again',
  children,
}) {
  return (
    <div className="cs-state cs-state--center" role="alert">
      <span className="cs-state__emblem cs-state__emblem--error" aria-hidden="true">
        <CinemaIcon name="alert" size={20} />
      </span>
      <p className="cs-state__title">{title}</p>
      <p className="cs-state__body">
        {error?.message ?? 'The booking service did not respond. Please try again.'}
      </p>
      {Array.isArray(error?.seatIds) && error.seatIds.length > 0 ? (
        <p className="cs-text-sm">
          Unavailable seat IDs: <span className="cs-mono">{error.seatIds.join(', ')}</span>
        </p>
      ) : null}
      {children}
      {onRetry ? (
        <button type="button" className="cs-button cs-button--secondary" onClick={onRetry}>
          <CinemaIcon name="refresh" size={16} />
          {retryLabel}
        </button>
      ) : null}
    </div>
  )
}
