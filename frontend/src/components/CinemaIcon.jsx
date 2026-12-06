const paths = {
  ticket: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM15 7v2m0 2v2m0 2v2',
  theatre: 'M3 20h18M5 20V9h14v11M3 9l9-6 9 6zM8 12v5m4-5v5m4-5v5',
  calendar: 'M5 5h14v15H5zM8 3v4m8-4v4M5 10h14',
  seat: 'M6 13V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v6M3 12l1 6h16l1-6M6 15h12M6 18v2m12-2v2',
  arrow: 'M4 12h15m-5-5 5 5-5 5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2',
  add: 'M12 5v14M5 12h14',
}

export function CinemaIcon({ name, size = 18 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
