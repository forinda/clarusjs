import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import hosted from './plugin/index.ts'
import { sockets } from './sockets.ts'

// The home page is answered per request, so each host is seen serving a page, not only files.
// sockets(): the site's WebSocket in dev and preview, as the hosts take it in production (#2118)
export default defineConfig({ plugins: [clarusjs({ routes: { '/': 'server' } }), hosted(), sockets()] })
