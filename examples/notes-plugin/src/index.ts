import { definePlugin } from 'clarusjs/plugin'
import { fileURLToPath } from 'node:url'

/** The options your plugin takes, from vite.config. */
export type Options = Record<string, never>

/**
 * clarusjs-notes: add it next to clarusjs in vite.config, `plugins: [clarusjs(), notes()]`.
 * The rules it keeps: https://clarusjs.com/reference/plugins (checkPlugin in test/plugin.test.ts checks them).
 */
export default function notes(options: Options = {}) {
  return definePlugin({
    name: 'clarusjs-notes',
    clarusjs: {
      setup(ctx) {
        void options
        // Values for the app, each made on first read: app.notes on the server (made once), useLocals().notes in each
        // request, and app.notes in the browser.
        ctx.provide.server(here('server'))
        ctx.provide.request(here('request'))
        ctx.provide.browser(here('browser'))
        // The variables it needs, checked at build, in dev and when the server starts (src/env.ts).
        ctx.env(here('env'))
      },
    },
  })
}

// A module of this package by name, without its extension: Vite finds src/<name>.ts in tests, dist/<name>.js built.
const here = (name: string) => fileURLToPath(new URL(`./${name}`, import.meta.url))
