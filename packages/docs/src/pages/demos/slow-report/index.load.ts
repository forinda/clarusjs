// The report's costly step: it runs only if the visitor is still there once ./+guard.ts is done.
import type { LoadContext } from 'clarusjs/server'
import { step } from '../../../demo-report-runs.ts'

export function load({ url }: LoadContext) {
  step(url, 'load')
  return { run: url.searchParams.get('run') ?? '' }
}
