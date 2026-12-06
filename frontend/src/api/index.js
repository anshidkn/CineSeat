import { API_MODE } from '../config.js'
import { createHttpApi } from './client.js'
import { createFixtureApi } from './fixtures.js'

/**
 * Fixtures are the default so the whole flow runs without the Django service.
 * Set VITE_API_MODE=live to use the real API through the Vite /api proxy.
 */
export const api = API_MODE === 'live' ? createHttpApi() : createFixtureApi()
