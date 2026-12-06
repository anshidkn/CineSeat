import { API_MODE } from '../config.js'
import { createHttpApi } from './client.js'
import { createFixtureApi } from './fixtures.js'

/**
 * The live Django API is the default and is reached through the Vite `/api`
 * proxy. Set `VITE_API_MODE=fixtures` only for frontend-only development;
 * automated tests inject a fixture API through `ApiProvider` instead.
 */
export const api = API_MODE === 'fixtures' ? createFixtureApi() : createHttpApi()
