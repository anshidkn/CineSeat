import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { AppRoutes } from '../App.jsx'
import { ApiProvider } from '../app/ApiContext.jsx'

/** Render the real route tree against an injected fixture API. */
export function renderApp(api, { route = '/' } = {}) {
  return render(
    <ApiProvider api={api}>
      <MemoryRouter initialEntries={[route]}>
        <AppRoutes />
      </MemoryRouter>
    </ApiProvider>,
  )
}
