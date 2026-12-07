import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { createTestApi, MINUTE } from '../test/testApi.js'
import { renderApp } from '../test/renderApp.jsx'

describe('customer booking flow', () => {
  it('moves from theatre list to seats, holds, confirms, and shows the confirmed booking', async () => {
    const user = userEvent.setup()
    const { api } = createTestApi()
    renderApp(api, { route: '/' })

    expect(await screen.findByRole('heading', { name: 'Grand Cinema' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /View shows at Grand Cinema/i }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Grand Cinema' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /Choose seats for Film A/i }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose your seats' })).toBeInTheDocument()
    expect(screen.getAllByText('Film A').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Seat A1, available' }))
    await user.click(screen.getByRole('button', { name: 'Seat A2, available' }))
    expect(screen.getByRole('button', { name: 'Seat A1, selected' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await user.click(screen.getByRole('button', { name: /Hold seats for 5 minutes/i }))

    expect(await screen.findByRole('heading', { name: 'Confirm your seats' })).toBeInTheDocument()
    expect(screen.getByText('Time left to confirm')).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent(/\d:\d{2}/)

    await user.type(screen.getByLabelText('Full name'), 'Asha Rao')
    await user.type(screen.getByLabelText('Phone number'), '98765 43210')
    await user.click(screen.getByRole('button', { name: 'Review and confirm' }))

    const dialog = await screen.findByRole('dialog', { name: 'Confirm this booking?' })
    expect(within(dialog).getByText(/Asha Rao/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm booking' }))

    expect(await screen.findByRole('heading', { name: 'Booking confirmed' })).toBeInTheDocument()
    expect(screen.getAllByText('CS-00001').length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Cancel this booking' })).toBeInTheDocument()
    expect(screen.getByText(/A1 and A2 at Grand Cinema/)).toBeInTheDocument()
  }, 15_000)

  it('reports taken seats, keeps the rest selected, and retries with a fresh request key', async () => {
    const user = userEvent.setup()
    const { api } = createTestApi()
    renderApp(api, { route: '/shows/11' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Choose your seats' })).toBeInTheDocument()
    expect(screen.getAllByText('Film A').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Seat A1, available' }))
    await user.click(screen.getByRole('button', { name: 'Seat A2, available' }))

    await api.createHold(11, { seatIds: [11001], requestId: 'another-customer' })
    const holdSpy = vi.spyOn(api, 'createHold')

    await user.click(screen.getByRole('button', { name: /Hold seats for 5 minutes/i }))

    expect(await screen.findByText('Some seats were taken first')).toBeInTheDocument()
    expect(await screen.findByText(/A2 is still selected/)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Seat A1, on hold' })).toBeInTheDocument()

    const selection = screen.getByRole('list', { name: 'Selected seats' })
    expect(within(selection).queryByText('A1')).not.toBeInTheDocument()
    expect(within(selection).getByText('A2')).toBeInTheDocument()

    const firstAttempt = holdSpy.mock.calls[0][1]
    await user.click(screen.getByRole('button', { name: /Hold seats for 5 minutes/i }))
    await waitFor(() => expect(holdSpy).toHaveBeenCalledTimes(2))
    expect(holdSpy.mock.calls[1][1].requestId).not.toBe(firstAttempt.requestId)
  })

  it('shows an expired hold with a link to choose seats again', async () => {
    const { api, advance } = createTestApi()
    const held = await api.createHold(11, { seatIds: [11003], requestId: 'expiring' })
    advance(5 * MINUTE + 1000)

    renderApp(api, { route: `/bookings/${held.reference}` })

    expect(await screen.findByRole('heading', { name: 'Your seats were released' })).toBeInTheDocument()
    expect(screen.getByText(/five-minute hold ended/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Choose seats again' })).toHaveAttribute(
      'href',
      '/shows/11',
    )
    expect(screen.queryByRole('heading', { name: 'Confirm your seats' })).not.toBeInTheDocument()
  })

  it('rejects a wrong phone when cancelling a confirmed booking, then cancels with the right one', async () => {
    const user = userEvent.setup()
    const { api } = createTestApi()
    const held = await api.createHold(11, { seatIds: [11001], requestId: 'cancel-confirmed' })
    await api.confirmBooking(held.reference, { name: 'Asha Rao', phone: '9876543210' })

    renderApp(api, { route: `/bookings/${held.reference}` })

    expect(await screen.findByRole('heading', { name: 'Booking confirmed' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cancel this booking' })).toBeInTheDocument()

    const phoneInput = screen.getByLabelText('Phone number on the booking')
    await user.type(phoneInput, '9999999999')
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))

    let dialog = await screen.findByRole('dialog', { name: 'Cancel this booking?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel booking' }))

    expect(
      await screen.findByText('No confirmed booking matches that phone number and reference.'),
    ).toBeInTheDocument()

    await user.clear(phoneInput)
    await user.type(phoneInput, '9876543210')
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))

    dialog = await screen.findByRole('dialog', { name: 'Cancel this booking?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel booking' }))

    expect(
      await screen.findByRole('heading', { name: 'This booking is cancelled' }),
    ).toBeInTheDocument()
  })

  it('drops a live hold without asking for a phone number', async () => {
    const user = userEvent.setup()
    const { api } = createTestApi()
    const held = await api.createHold(11, { seatIds: [11004], requestId: 'drop-hold' })

    renderApp(api, { route: `/bookings/${held.reference}` })

    expect(await screen.findByRole('heading', { name: 'Confirm your seats' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel hold' }))

    const dialog = await screen.findByRole('dialog', { name: 'Cancel this hold?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel hold' }))

    expect(
      await screen.findByRole('heading', { name: 'This booking is cancelled' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Hold cancelled')).toBeInTheDocument()
  })

  it('renders a confirmed ticket stub cleanly for a full UUID reference and long movie title', async () => {
    const fullUuid = '550e8400-e29b-41d4-a716-446655440000'
    const longTitle = 'The Extraordinarily Long Midnight Retrospective Screening of Cinema History'
    const { api } = createTestApi({
      seed: {
        theatres: [{ id: 1, slug: 'grand', name: 'Grand Cinema', layout: { rows: 2, columns: 4 } }],
        shows: [{ id: 11, theatre_id: 1, movie_title: longTitle, starts_at: '2026-12-06T18:00:00+05:30' }],
        bookings: [],
      },
      referenceFactory: () => fullUuid,
    })
    const held = await api.createHold(11, { seatIds: [11001, 11002], requestId: 'uuid-stub' })
    await api.confirmBooking(held.reference, { name: 'Asha Rao', phone: '9876543210' })

    renderApp(api, { route: `/bookings/${fullUuid}` })

    expect(await screen.findByRole('heading', { name: 'Booking confirmed' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: longTitle })).toBeInTheDocument()
    expect(screen.getAllByText(fullUuid).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByRole('link', { name: 'Book another show' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Look up this booking' })).toHaveAttribute('href', '/lookup')
  })
})
