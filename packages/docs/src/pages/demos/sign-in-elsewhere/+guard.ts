// The folder guard of /demos/sign-in-elsewhere: like /members, but signed-out visitors are sent to another origin, as
// to a sign-in provider. A fragment navigation here loads the page normally and the browser follows the redirect once:
// the navigator doesn't follow it itself (#1543), so the provider never gets a stray request first.
import { redirect, type GuardContext } from 'clarusjs/server'

export function guard({ locals, url }: GuardContext) {
  if (!locals.user) return redirect('https://auth.example.com/authorize?return_to=' + encodeURIComponent(url.pathname))
}
