import { useEffect, useMemo, useRef, useState } from 'react'

import styles from './SeatMap.module.css'

const STATUS_LABEL = {
  available: 'available',
  held: 'on hold',
  booked: 'booked',
}

const NAV_KEYS = new Set(['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

function rowLabel(row) {
  return row >= 1 && row <= 26 ? String.fromCharCode(64 + row) : `R${row}`
}

function hasAisleBefore(column, columnCount) {
  if (column <= 1) return false
  if (columnCount >= 12) return (column - 1) % 4 === 0
  if (columnCount >= 6) return column === Math.floor(columnCount / 2) + 1
  return false
}

/**
 * Keyboard-first seat picker. Only one seat is in the tab order at a time;
 * arrows move within the grid, Home/End jump within a row, and Space/Enter
 * toggles an available seat (button semantics).
 */
export function SeatMap({
  seats,
  selectedIds,
  onToggle,
  disabled = false,
  readOnly = false,
  label = 'Seat map',
}) {
  const ordered = useMemo(
    () => [...seats].sort((a, b) => a.row - b.row || a.column - b.column),
    [seats],
  )
  const rows = useMemo(() => {
    const grouped = new Map()
    for (const seat of ordered) {
      if (!grouped.has(seat.row)) grouped.set(seat.row, [])
      grouped.get(seat.row).push(seat)
    }
    return [...grouped.entries()]
  }, [ordered])
  const columnCount = useMemo(
    () => seats.reduce((max, seat) => Math.max(max, seat.column), 0),
    [seats],
  )

  const seatRefs = useRef(new Map())
  const firstAvailable = ordered.find((seat) => seat.status === 'available') ?? ordered[0]
  const [focusedId, setFocusedId] = useState(firstAvailable?.id ?? null)

  useEffect(() => {
    if (focusedId != null && ordered.some((seat) => seat.id === focusedId)) return
    setFocusedId(firstAvailable?.id ?? null)
  }, [ordered, focusedId, firstAvailable])

  function moveFocus(target) {
    if (!target) return
    setFocusedId(target.id)
    seatRefs.current.get(target.id)?.focus()
  }

  function handleKeyDown(event, seat) {
    if (!NAV_KEYS.has(event.key)) return
    event.preventDefault()

    const rowIndex = rows.findIndex(([row]) => row === seat.row)
    const rowSeats = rows[rowIndex]?.[1] ?? []
    const indexInRow = rowSeats.findIndex((candidate) => candidate.id === seat.id)
    const above = rows[rowIndex - 1]?.[1] ?? []
    const below = rows[rowIndex + 1]?.[1] ?? []
    const clampIndex = (list) => Math.min(indexInRow, Math.max(0, list.length - 1))

    let target
    switch (event.key) {
      case 'ArrowRight':
        target = rowSeats[indexInRow + 1]
        break
      case 'ArrowLeft':
        target = rowSeats[indexInRow - 1]
        break
      case 'ArrowUp':
        target = above[clampIndex(above)]
        break
      case 'ArrowDown':
        target = below[clampIndex(below)]
        break
      case 'Home':
        target = rowSeats[0]
        break
      case 'End':
        target = rowSeats[rowSeats.length - 1]
        break
      default:
        break
    }
    moveFocus(target)
  }

  function handleActivate(seat) {
    if (disabled || seat.status !== 'available') return
    onToggle(seat)
  }

  return (
    <div className={styles.wrap} data-readonly={readOnly ? 'true' : 'false'}>
      {!readOnly && (
        <p className="cs-visually-hidden" id="seat-map-help">
          Use the arrow keys to move between seats. Press Home or End to jump within a row. Press
          Space or Enter to select or deselect an available seat. Unavailable seats are announced
          and cannot be selected.
        </p>
      )}
      <div className={styles.screen} aria-hidden="true">
        <span>Screen</span>
      </div>
      <div
        className={styles.scroller}
        tabIndex={readOnly ? 0 : undefined}
        role={readOnly ? 'region' : undefined}
        aria-label={readOnly ? label : undefined}
      >
        <div
          className={styles.grid}
          role="group"
          aria-label={label}
          aria-describedby={readOnly ? undefined : 'seat-map-help'}
        >
          <div className={styles.headerRow} aria-hidden="true">
            <span className={styles.corner} />
            {Array.from({ length: columnCount }, (_, index) => {
              const column = index + 1
              return (
                <span
                  key={column}
                  className={`${styles.colHeader} ${
                    hasAisleBefore(column, columnCount) ? styles.aisle : ''
                  }`}
                >
                  {column}
                </span>
              )
            })}
            <span className={styles.corner} />
          </div>

          {rows.map(([row, rowSeats]) => (
            <div key={row} className={styles.row}>
              <span className={styles.rowLabel} aria-hidden="true">
                {rowLabel(row)}
              </span>
              {rowSeats.map((seat) => {
                const selected = !readOnly && selectedIds.has(seat.id)
                const unavailable = seat.status !== 'available'
                const stateLabel = selected ? 'selected' : STATUS_LABEL[seat.status] ?? seat.status
                const statusClass = selected ? styles.selected : styles[seat.status] ?? ''
                const name = `Seat ${seat.label}, ${stateLabel}`
                const className = `${styles.seat} ${statusClass} ${
                  hasAisleBefore(seat.column, columnCount) ? styles.aisle : ''
                }`
                const content = <span className={styles.cushion}>{seat.column}</span>
                if (readOnly) {
                  return (
                    <span key={seat.id} role="img" aria-label={name} className={className}>
                      {content}
                    </span>
                  )
                }
                return (
                  <button
                    key={seat.id}
                    ref={(node) => {
                      if (node) seatRefs.current.set(seat.id, node)
                      else seatRefs.current.delete(seat.id)
                    }}
                    type="button"
                    className={className}
                    aria-pressed={selected}
                    aria-disabled={unavailable || disabled || undefined}
                    aria-label={name}
                    tabIndex={seat.id === focusedId ? 0 : -1}
                    data-seat-id={seat.id}
                    onClick={() => handleActivate(seat)}
                    onFocus={() => setFocusedId(seat.id)}
                    onKeyDown={(event) => handleKeyDown(event, seat)}
                  >
                    {content}
                  </button>
                )
              })}
              <span className={`${styles.rowLabel} ${styles.rowLabelEnd}`} aria-hidden="true">
                {rowLabel(row)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function SeatLegend({ readOnly = false }) {
  return (
    <ul className={styles.legend} aria-label="Seat legend">
      <li>
        <span className={`${styles.swatch} ${styles.available}`} aria-hidden="true" />
        Available
      </li>
      {!readOnly && (
        <li>
          <span className={`${styles.swatch} ${styles.selected}`} aria-hidden="true" />
          Selected
        </li>
      )}
      <li>
        <span className={`${styles.swatch} ${styles.held}`} aria-hidden="true" />
        On hold
      </li>
      <li>
        <span className={`${styles.swatch} ${styles.booked}`} aria-hidden="true" />
        Booked
      </li>
    </ul>
  )
}
