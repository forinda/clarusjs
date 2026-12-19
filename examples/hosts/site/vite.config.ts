import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import hosted from './plugin/index.ts'

// The home page is answered per request, so each host is seen serving a page, not only files.
export default defineConfig({ plugins: [clarusjs({ routes: { '/': 'server' } }), hosted()] })
