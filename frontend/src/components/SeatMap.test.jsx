import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { SeatMap } from './SeatMap.jsx'

const seats = [
  { id: 1, label: 'A1', row: 1, column: 1, status: 'available' },
  { id: 2, label: 'A2', row: 1, column: 2, status: 'available' },
  { id: 3, label: 'A3', row: 1, column: 3, status: 'booked' },
  { id: 4, label: 'B1', row: 2, column: 1, status: 'available' },
  { id: 5, label: 'B2', row: 2, column: 2, status: 'held' },
  { id: 6, label: 'B3', row: 2, column: 3, status: 'available' },
]

describe('SeatMap', () => {
  it('toggles available seats and ignores unavailable ones', async () => {
    const user = userEvent.setup()
    const onToggle = vi.fn()
    render(<SeatMap seats={seats} selectedIds={new Set()} onToggle={onToggle} />)

    await user.click(screen.getByRole('button', { name: 'Seat A1, available' }))
    expect(onToggle).toHaveBeenCalledWith(seats[0])

    await user.click(screen.getByRole('button', { name: 'Seat A3, booked' }))
    expect(onToggle).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Seat B2, on hold' }))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('moves focus with arrow keys and Home/End, with one seat in the tab order', async () => {
    const user = userEvent.setup()
    render(<SeatMap seats={seats} selectedIds={new Set()} onToggle={() => {}} />)

    const a1 = screen.getByRole('button', { name: 'Seat A1, available' })
    expect(a1).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('button', { name: 'Seat A2, available' })).toHaveAttribute(
      'tabindex',
      '-1',
    )

    a1.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('button', { name: 'Seat A2, available' })).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: 'Seat B2, on hold' })).toHaveFocus()

    await user.keyboard('{Home}')
    expect(screen.getByRole('button', { name: 'Seat B1, available' })).toHaveFocus()

    await user.keyboard('{End}')
    expect(screen.getByRole('button', { name: 'Seat B3, available' })).toHaveFocus()
  })

  it('reports selected seats with aria-pressed', () => {
    render(<SeatMap seats={seats} selectedIds={new Set([1])} onToggle={() => {}} />)
    expect(screen.getByRole('button', { name: 'Seat A1, selected' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Seat A2, available' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })
})
