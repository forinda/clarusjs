// src/pages/+guard.ts
import { redirect, type GuardContext } from 'clarusjs/server'

export function guard({ request, url }: GuardContext) {
  // Cron has no session: the jobs endpoints check their own key
  if (url.pathname.startsWith('/api/jobs/')) return
  if (!request.headers.get('cookie')?.includes('session=')) return redirect('/sign-in')
}
