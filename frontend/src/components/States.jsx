export function LoadingState({ label = 'Loading…' }) {
  return (
    <div className="cs-state cs-state--center" role="status" aria-live="polite">
      <span className="cs-spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  )
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="cs-state cs-state--center">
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
          {retryLabel}
        </button>
      ) : null}
    </div>
  )
}
