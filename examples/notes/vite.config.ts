import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import notes from 'clarusjs-notes'

// The home page is answered per request: it shows the notes as they are now.
export default defineConfig({ plugins: [clarusjs({ env: './src/env.ts', routes: { '/': 'server' } }), notes()] })
