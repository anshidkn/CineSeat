export function StatusBanner({
  tone = 'info',
  title,
  children,
  action,
  onDismiss,
  dismissLabel = 'Dismiss',
}) {
  const isUrgent = tone === 'error' || tone === 'warning'
  return (
    <div
      className={`cs-banner cs-banner--${tone}`}
      role={isUrgent ? 'alert' : 'status'}
      aria-live={isUrgent ? 'assertive' : 'polite'}
    >
      {title ? <p className="cs-banner__title">{title}</p> : null}
      {children ? <div className="cs-text-sm">{children}</div> : null}
      {action || onDismiss ? (
        <div className="cs-banner__actions">
          {action}
          {onDismiss ? (
            <button
              type="button"
              className="cs-button cs-button--ghost cs-button--sm"
              onClick={onDismiss}
            >
              {dismissLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
