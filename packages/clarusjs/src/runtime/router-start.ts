// The client router's entry (cl-router.js): starts router.ts on a client route's shell. Without exports, so the
// bundler keeps none of router.ts's in the chunk (bytes).
import { latest, takeOver } from './navigate.ts'
import { matchRoute, show, swapIn, type Entry } from './router.ts'

const routes = globalThis.document?.getElementById('cl-routes')
if (routes) {
  const table = JSON.parse(routes.textContent!) as Entry[]
  // The first render is current until a navigation is taken over.
  show(new URL(location.href), table, () => !latest).catch((err: Error) => {
    if (latest) return
    // The site's 404 or 500 page, at this same URL (its title as written); plain text when the site has none.
    fetch(routes.dataset.base! + (/^404/.test(err.message) ? 404 : 500))
      .then((res) => (res.ok ? res.text() : Promise.reject()))
      .then((html) => swapIn(html), () => { document.body.textContent = 'Could not load page.' })
  })
  // Later navigations to client routes.
  takeOver((url) => matchRoute(table, url.pathname) && ((url, isCurrent, signal) => show(url, table, isCurrent, undefined, (src) => fetch(src, { signal }))))
}
