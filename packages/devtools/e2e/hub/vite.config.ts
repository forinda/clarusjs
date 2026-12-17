// The fixture app (e2e/app) with Vite DevTools on: the hub's dock shows the clarusjs entry instead of our button.
// clientAuth off so a fresh test browser needn't be approved; dev only, on localhost.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import { clarusjsDevtools } from '../../src/index.ts'

export default defineConfig({
  root: fileURLToPath(new URL('../app', import.meta.url)),
  devtools: { enabled: true, clientAuth: false },
  plugins: [clarusjs({ routes: { '/admin/*': 'server' } }), clarusjsDevtools()],
})
