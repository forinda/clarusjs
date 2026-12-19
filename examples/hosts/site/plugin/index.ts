// A plugin's values inside another host: app.greeting (made once) and useLocals().visitor (made per request, kept by
// AsyncLocalStorage: a host that lost the async context across an await would answer with another request's).
import { definePlugin } from 'clarusjs/plugin'
import { fileURLToPath } from 'node:url'

export default function hosted() {
  return definePlugin({
    name: 'hosted',
    clarusjs: {
      setup(ctx) {
        ctx.provide.server(fileURLToPath(new URL('./server', import.meta.url)))
        ctx.provide.request(fileURLToPath(new URL('./request', import.meta.url)))
      },
    },
  })
}
