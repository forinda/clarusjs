import { definePlugin } from 'clarusjs/plugin'
// @kind provide env
import { fileURLToPath } from 'node:url'
// @end

/** The options your plugin takes, from vite.config. */
export type Options = Record<string, never>

/**
 * __NAME__: add it next to clarusjs in vite.config, `plugins: [clarusjs(), __ID__()]`.
 * The rules it keeps: https://clarusjs.com/reference/plugins (checkPlugin in test/plugin.test.ts checks them).
 */
export default function __ID__(options: Options = {}) {
  return definePlugin({
    name: '__NAME__',
    clarusjs: {
      setup(ctx) {
        void options
        // @kind hooks
        // The pages step: add or change site files, before the CSP, _headers, the secret check and precompression.
        ctx.hook('pages', (build) => {
          build.writeFile('__ID__.txt', 'built by __NAME__\n')
        })
        // @end
        // @kind adapter
        // A deployment adapter (one per build). Its package step writes host output after the site is checked;
        // files it writes in dist/client must be listed in hostFiles.
        ctx.adapter({
          id: '__NAME__',
          hostFiles: ['_host.json'],
          package(build) {
            build.writeFile('_host.json', JSON.stringify({ routes: build.serverRoutes.map((r) => r.path) }))
          },
        })
        // @end
        // @kind provide
        // Values for the app, each made on first read: app.__ID__ on the server (made once), useLocals().__ID__ in each
        // request, and app.__ID__ in the browser.
        ctx.provide.server(here('server'))
        ctx.provide.request(here('request'))
        ctx.provide.browser(here('browser'))
        // @end
        // @kind env
        // The variables it needs, checked at build, in dev and when the server starts (src/env.ts).
        ctx.env(here('env'))
        // @end
      },
    },
  })
}
// @kind provide env

// A module of this package by name, without its extension: Vite finds src/<name>.ts in tests, dist/<name>.js built.
const here = (name: string) => fileURLToPath(new URL(`./${name}`, import.meta.url))
// @end
// @kind provide

// What it provides, typed in every app that uses the plugin (this ships in the built index.d.ts).
declare module 'clarusjs/server' {
  interface App { __ID__: { greeting: string } }
  interface Locals { __ID__: { path: string } }
}
declare module 'clarusjs/runtime' {
  interface App { __ID__: { mode: string } }
}
// @end
