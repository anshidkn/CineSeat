// Shared, reversible demo defaults. Keep these in one place so policy changes
// are a one-line edit and every screen stays consistent with the API contract.
export const APP_NAME = 'CineSeat'
export const TIME_ZONE = 'Asia/Kolkata'
export const TIME_ZONE_OFFSET_MINUTES = 330

/** A hold is exactly five minutes long. */
export const HOLD_MINUTES = 5
export const HOLD_MS = HOLD_MINUTES * 60 * 1000

/** A fresh hold needs at least this much lead time before the show starts. */
export const MIN_LEAD_MINUTES = 5
export const MIN_LEAD_MS = MIN_LEAD_MINUTES * 60 * 1000

/** Distinct seats allowed in one booking. */
export const MAX_SEATS_PER_BOOKING = 8

/**
 * The live Django API behind the Vite `/api` proxy is the default, so Compose
 * and plain `npm run dev` exercise real bookings. Opt into fixtures only for
 * frontend-only work with an explicit `VITE_API_MODE=fixtures`; tests inject
 * their own fixture API instead of relying on this flag.
 */
const requestedApiMode = (import.meta.env?.VITE_API_MODE ?? '').trim().toLowerCase()
export const API_MODE = requestedApiMode === 'fixtures' ? 'fixtures' : 'live'
