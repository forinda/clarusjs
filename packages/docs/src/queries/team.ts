// The page data demo's query (guide/stores, #838 P4): seeded by the page's load(), so the first answer needs no request.
// api() asks under the site's base (a build under /docs/ too).
import { api } from 'clarusjs/fetch'
import { query } from 'clarusjs/fetch/cache'
import type { Team } from '../demo-team.ts'

export const team = query('demo-team', (id: number, { signal }) => api('/api/demo-team', 'GET', { query: { id } }, { signal }) as Promise<Team>)
