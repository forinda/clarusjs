import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import { definePlugin } from 'clarusjs/plugin'
import { clarusjsDevtools } from '../../src/index.ts'

// A plugin for the Plugins tab: a server value, an env contract (FIXTURE_TOKEN stays missing) and a devtools panel it
// serves itself.
const fixture = definePlugin({
  name: 'clarusjs-fixture',
  clarusjs: { setup(ctx) {
    ctx.provide.server(fileURLToPath(new URL('./plugin/server.ts', import.meta.url)))
    ctx.env(new URL('./plugin/env.ts', import.meta.url))
    ctx.devtools.panel({ id: 'fixture', title: 'Fixture data', icon: 'ph:database', url: '/__fixture/' })
  } },
  configureServer(server) {
    server.middlewares.use('/__fixture', (_req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end('<!doctype html><title>Fixture panel</title><h1>Fixture panel</h1>')
    })
  },
})

export default defineConfig({ plugins: [clarusjs({ routes: { '/admin/*': 'server' } }), clarusjsDevtools(), fixture] })
