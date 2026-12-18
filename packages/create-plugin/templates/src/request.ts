// @file-kind provide
// Request values: each made on first read of useLocals().<key> in a request (a load(), a guard, an endpoint), once
// per request. The context has request, cookies, app, platform and env.
import type { RequestMakers } from 'clarusjs/server'

export default {
  __ID__: ({ request }) => ({ path: new URL(request.url).pathname }),
} satisfies RequestMakers

// Its type in every app that uses the plugin: clarusjs writes .clarusjs/plugins.d.ts, importing this module.
declare module 'clarusjs/server' {
  interface Locals { __ID__: { path: string } }
}
