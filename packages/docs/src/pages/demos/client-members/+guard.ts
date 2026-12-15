// A guarded client route (#1545): the shell and page module are public files; this guard runs per request for the
// page's data (__data.json), before its load(). Signed out, visitors are sent to the Auth guide's demo to sign in.
import { redirect, type GuardContext } from 'clarusjs/server'

export function guard({ locals, url }: GuardContext) {
  if (!locals.user) return redirect('/guide/auth?next=' + encodeURIComponent(url.pathname) + '#islands-and-endpoints')
}
