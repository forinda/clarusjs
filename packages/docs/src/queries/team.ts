// The page data demo's query (guide/stores, #838 P4): seeded by the page's load(), so the first answer needs no request.
import { json } from 'clarusjs/fetch'
import { query } from 'clarusjs/fetch/cache'
import type { Team } from '../demo-team.ts'

export const team = query('demo-team', (id: number, { signal }) => json<Team>(`/api/demo-team?id=${id}`, { signal }))
