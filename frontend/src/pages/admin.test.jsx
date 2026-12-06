import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { createTestApi } from '../test/testApi.js'
import { renderApp } from '../test/renderApp.jsx'

describe('operator panel', () => {
  it('validates, creates a show, resets the form, and reports a duplicate start', async () => {
    const user = userEvent.setup()
    const { api } = createTestApi()
    renderApp(api, { route: '/admin' })

    expect(await screen.findByRole('heading', { name: 'Upcoming shows' })).toBeInTheDocument()
    expect(await screen.findByText('Film A')).toBeInTheDocument()

    const theatre = screen.getByLabelText('Theatre')
    await waitFor(() => expect(theatre).toHaveValue('1'))

    const title = screen.getByLabelText('Movie title')
    const start = screen.getByLabelText('Starts at (IST)')

    await user.click(screen.getByRole('button', { name: 'Create show' }))
    expect(await screen.findByText('Enter a movie title.')).toBeInTheDocument()
    expect(screen.getByText('Choose a valid date and time.')).toBeInTheDocument()

    await user.type(title, 'New Film')
    fireEvent.change(start, { target: { value: '2026-12-07T18:30' } })
    await user.click(screen.getByRole('button', { name: 'Create show' }))

    expect(await screen.findByText('Show created')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'New Film' })).toBeInTheDocument()
    expect(title).toHaveValue('')
    expect(start).toHaveValue('')

    await user.type(title, 'Clash')
    fireEvent.change(start, { target: { value: '2026-12-06T17:30' } })
    await user.click(screen.getByRole('button', { name: 'Create show' }))

    expect(
      await screen.findByText('That theatre already has a show at this start time.'),
    ).toBeInTheDocument()
  }, 15_000)

  it('links to operator sections at /admin/ and reads availability for the chosen show', async () => {
    const user = userEvent.setup()
    const { api } = createTestApi()
    const hold = await api.createHold(13, { seatIds: [13001], requestId: 'availability-test' })
    renderApp(api, { route: '/admin/' })

    const nav = within(screen.getByRole('navigation', { name: 'Operator' }))
    await screen.findByRole('heading', { name: 'Seat availability' })
    for (const [name, id] of [
      ['Theatres', 'theatres'], ['Show schedule', 'schedule'],
      ['Create a show', 'create-show'], ['Seat availability', 'availability'],
    ]) {
      expect(nav.getByRole('link', { name })).toHaveAttribute('href', `#${id}`)
      expect(document.getElementById(id)).toBeInTheDocument()
    }
    expect(await screen.findByText('8 of 8 seats available')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Show to inspect'), '13')
    const map = within(await screen.findByRole('group', { name: 'Film C availability' }))
    expect(map.getByRole('img', { name: 'Seat A1, on hold' })).toBeInTheDocument()
    expect(map.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText('5 of 6 seats available')).toBeInTheDocument()

    await api.cancelBooking(hold.reference, {})
    await user.click(screen.getByRole('button', { name: 'Refresh availability' }))
    expect(await map.findByRole('img', { name: 'Seat A1, available' })).toBeInTheDocument()
    expect(screen.getByText('6 of 6 seats available')).toBeInTheDocument()
  })

  it('recovers from a transient load failure', async () => {
    const user = userEvent.setup()
    const { api } = createTestApi({ faults: { operatorShows: [{ status: 503 }] } })
    renderApp(api, { route: '/admin' })

    expect(await screen.findByText('Could not load the operator panel')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('heading', { name: 'Upcoming shows' })).toBeInTheDocument()
    expect(screen.getByText('Film A')).toBeInTheDocument()
  })

  it('shows an empty schedule when the seed has no shows', async () => {
    const { api } = createTestApi({
      seed: {
        theatres: [{ id: 1, slug: 'grand', name: 'Grand Cinema', layout: { rows: 2, columns: 4 } }],
        shows: [],
        bookings: [],
      },
    })
    renderApp(api, { route: '/admin' })

    expect(await screen.findByText('No upcoming shows yet')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
