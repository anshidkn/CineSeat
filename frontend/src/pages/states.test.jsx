import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { createTestApi, makeTestSeed, TEST_SHOWS } from '../test/testApi.js'
import { renderApp } from '../test/renderApp.jsx'

describe('empty, error, and not-found states', () => {
  it('recovers the theatre list after a transient failure', async () => {
    const user = userEvent.setup()
    const { api } = createTestApi({ faults: { theatres: [{ status: 503 }] } })
    renderApp(api, { route: '/' })

    expect(await screen.findByText('Could not load theatres')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Grand Cinema' })).toBeInTheDocument()
  })

  it('renders a 404 route with a way back', async () => {
    const { api } = createTestApi()
    renderApp(api, { route: '/missing' })

    expect(await screen.findByText('Page not found')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to theatres' })).toHaveAttribute('href', '/')
  })

  it('reports a missing booking and links to lookup', async () => {
    const { api } = createTestApi()
    renderApp(api, { route: '/bookings/CS-NOPE' })

    expect(await screen.findByText('Booking not found')).toBeInTheDocument()
    expect(screen.getByText('That booking could not be found.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Find a booking by phone' })).toHaveAttribute(
      'href',
      '/lookup',
    )
  })

  it('shows an empty theatre and an unknown theatre separately', async () => {
    const { api } = createTestApi({
      seed: makeTestSeed({ shows: TEST_SHOWS.slice(0, 2) }),
    })
    const first = renderApp(api, { route: '/theatres/riverside' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Showtimes at Riverside' })).toBeInTheDocument()
    expect(screen.getByText('No shows are scheduled yet')).toBeInTheDocument()

    first.unmount()

    renderApp(api, { route: '/theatres/ghost' })
    expect(await screen.findByText('Could not load this theatre')).toBeInTheDocument()
    expect(screen.getByText('That theatre could not be found.')).toBeInTheDocument()
  })
})
