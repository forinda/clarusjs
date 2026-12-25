// The Scheduled work guide's app (/guide/scheduled-work): what the guide shows, checked and run by test/scheduled-work.test.ts.
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'

export default defineConfig({
  plugins: [clarusjs({ routes: { '/*': 'server' } })],
})
