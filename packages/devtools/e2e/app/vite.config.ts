import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import { definePlugin } from 'clarusjs/plugin'
import { clarusjsDevtools } from '../../src/index.ts'

// A plugin for the Plugins tab: a server value and an env contract (FIXTURE_TOKEN stays missing).
const fixture = definePlugin({ name: 'clarusjs-fixture', clarusjs: { setup(ctx) {
  ctx.provide.server(fileURLToPath(new URL('./plugin/server.ts', import.meta.url)))
  ctx.env(new URL('./plugin/env.ts', import.meta.url))
} } })

export default defineConfig({ plugins: [clarusjs({ routes: { '/admin/*': 'server' } }), clarusjsDevtools(), fixture] })
