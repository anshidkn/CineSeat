import { BrowserRouter, Route, Routes } from 'react-router-dom'

import { api } from './api/index.js'
import { ApiProvider } from './app/ApiContext.jsx'
import { AdminLayout, Layout } from './components/Layout.jsx'
import AdminPage from './pages/AdminPage.jsx'
import BookingPage from './pages/BookingPage.jsx'
import HomePage from './pages/HomePage.jsx'
import LookupPage from './pages/LookupPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import SeatMapPage from './pages/SeatMapPage.jsx'
import TheatreShowsPage from './pages/TheatreShowsPage.jsx'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="theatres/:slug" element={<TheatreShowsPage />} />
        <Route path="shows/:showId" element={<SeatMapPage />} />
        <Route path="bookings/:reference" element={<BookingPage />} />
        <Route path="lookup" element={<LookupPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="admin" element={<AdminLayout />}>
        <Route index element={<AdminPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <ApiProvider api={api}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ApiProvider>
  )
}
