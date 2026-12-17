import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'

// The devtools panel (#1653): a clarusjs app, built into the package's dist/panel (scripts/build-panel.mjs) and served by
// clarusjsDevtools() at /__clarusjs/devtools/. Never compiled by the app's own plugin. #devtools/ is the package's src/.
export default defineConfig({
  base: '/__clarusjs/devtools/',
  resolve: { alias: { '#devtools': fileURLToPath(new URL('../src', import.meta.url)) } },
  plugins: [clarusjs()],
})
