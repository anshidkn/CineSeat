import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { createTestApi, MINUTE } from '../test/testApi.js'
import { renderApp } from '../test/renderApp.jsx'

async function seedBookings(api, advance) {
  const first = await api.createHold(11, { seatIds: [11001], requestId: 'lookup-one' })
  await api.confirmBooking(first.reference, { name: 'Asha Rao', phone: '9876543210' })
  advance(MINUTE)

  const second = await api.createHold(12, { seatIds: [12001], requestId: 'lookup-two' })
  await api.confirmBooking(second.reference, { name: 'Asha Rao', phone: '9876543210' })
  await api.cancelBooking(second.reference, { phone: '9876543210' })

  return { first, second }
}

describe('booking lookup', () => {
  it('validates the phone, lists confirmed and cancelled history newest first, and hides contact details', async () => {
    const user = userEvent.setup()
    const { api, advance } = createTestApi()
    const { first, second } = await seedBookings(api, advance)

    renderApp(api, { route: '/lookup' })

    const phoneInput = screen.getByLabelText('Phone number')
    await user.type(phoneInput, '123')
    await user.click(screen.getByRole('button', { name: 'Find bookings' }))
    expect(
      screen.getByText(/Enter a valid phone number/i),
    ).toBeInTheDocument()

    await user.clear(phoneInput)
    await user.type(phoneInput, '98765 43210')
    await user.click(screen.getByRole('button', { name: 'Find bookings' }))

    expect(await screen.findByText('2 bookings found')).toBeInTheDocument()
    const results = screen.getByRole('list', { name: 'Booking results' })
    const items = within(results).getAllByRole('listitem')
    expect(items).toHaveLength(2)

    expect(items[0]).toHaveTextContent(second.reference)
    expect(items[0]).toHaveTextContent('Cancelled')
    expect(items[1]).toHaveTextContent(first.reference)
    expect(items[1]).toHaveTextContent('Confirmed')

    expect(screen.queryByText('+919876543210')).not.toBeInTheDocument()
    expect(screen.queryByText('9876543210')).not.toBeInTheDocument()
    expect(screen.queryByText('Asha Rao')).not.toBeInTheDocument()
  })

  it('shows an empty result and offers a retry after a transient failure', async () => {
    const user = userEvent.setup()
    const { api } = createTestApi({ faults: { lookup: [{ status: 503 }] } })

    renderApp(api, { route: '/lookup' })
    await user.type(screen.getByLabelText('Phone number'), '9876543210')
    await user.click(screen.getByRole('button', { name: 'Find bookings' }))

    expect(await screen.findByText('Could not look up bookings')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('No bookings for that number')).toBeInTheDocument()
  })

  it('renders a full UUID reference and long movie title cleanly with accessible booking link', async () => {
    const user = userEvent.setup()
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
    const held = await api.createHold(11, { seatIds: [11001], requestId: 'uuid-lookup' })
    await api.confirmBooking(held.reference, { name: 'Asha Rao', phone: '9876543210' })

    renderApp(api, { route: '/lookup' })
    await user.type(screen.getByLabelText('Phone number'), '9876543210')
    await user.click(screen.getByRole('button', { name: 'Find bookings' }))

    expect(await screen.findByText(fullUuid)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: longTitle })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: `View booking ${fullUuid}` })).toHaveAttribute(
      'href',
      `/bookings/${fullUuid}`,
    )
  })
})
