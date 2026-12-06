import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Countdown } from './Countdown.jsx'
import { toIsoWithOffset } from '../lib/time.js'

const T0 = Date.UTC(2026, 11, 6, 10, 0, 0)
const iso = (epochMs) => toIsoWithOffset(epochMs)

afterEach(() => {
  vi.useRealTimers()
})

describe('Countdown', () => {
  it('anchors to server time and announces the final minute and expiry', () => {
    vi.useFakeTimers()
    let nowValue = 0
    const now = () => nowValue
    const onExpire = vi.fn()

    render(
      <Countdown
        expiresAt={iso(T0 + 5 * 60 * 1000)}
        serverTime={iso(T0)}
        now={now}
        onExpire={onExpire}
        tickMs={250}
      />,
    )

    expect(screen.getByRole('timer')).toHaveTextContent('5:00')

    nowValue = 4 * 60 * 1000 + 1000
    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(screen.getByRole('timer')).toHaveTextContent('0:59')
    expect(screen.getByText('One minute left.')).toBeInTheDocument()
    expect(onExpire).not.toHaveBeenCalled()

    nowValue = 5 * 60 * 1000
    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(screen.getByRole('timer')).toHaveTextContent('0:00')
    expect(onExpire).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Hold expired. Choose your seats again.')).toBeInTheDocument()
  })

  it('does not go negative and marks the element expired', () => {
    vi.useFakeTimers()
    let nowValue = 0
    const now = () => nowValue

    render(
      <Countdown
        expiresAt={iso(T0 + 1000)}
        serverTime={iso(T0)}
        now={now}
        tickMs={250}
      />,
    )
    expect(screen.getByText('Time left to confirm').parentElement).toHaveAttribute(
      'data-expired',
      'false',
    )

    nowValue = 30_000
    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(screen.getByRole('timer')).toHaveTextContent('0:00')
    expect(screen.getByText('Time left to confirm').parentElement).toHaveAttribute(
      'data-expired',
      'true',
    )
  })
})
