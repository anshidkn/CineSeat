const paths = {
  ticket: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM15 7v2m0 2v2m0 2v2',
  theatre: 'M3 20h18M5 20V9h14v11M3 9l9-6 9 6zM8 12v5m4-5v5m4-5v5',
  calendar: 'M5 5h14v15H5zM8 3v4m8-4v4M5 10h14',
  seat: 'M6 13V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v6M3 12l1 6h16l1-6M6 15h12M6 18v2m12-2v2',
  arrow: 'M4 12h15m-5-5 5 5-5 5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2',
  add: 'M12 5v14M5 12h14',
  search: 'M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm10 2-4.35-4.35',
  check: 'M20 6 9 17l-5-5',
  alert: 'M12 9v4m0 4h.01M10.3 3.9 2.6 17.3A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.7L13.7 3.9a2 2 0 0 0-3.4 0z',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4m8 0h4M4 15h4m8 0h4',
  refresh: 'M3 12a9 9 0 0 1 15.3-6.4L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.3 6.4L3 16M3 21v-5h5',
  image: 'M4 5h16v14H4zM4 16l4.5-4.5 3 3L15 11l5 5M9.5 9.5h.01',
  upload: 'M12 16V4m0 0L7 9m5-5 5 5M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2',
  close: 'M6 6l12 12M18 6L6 18',
}

export function CinemaIcon({ name, size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name] ?? paths.ticket} />
    </svg>
  )
}
