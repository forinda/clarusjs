import { definePlugin } from 'clarusjs/plugin'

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
      },
    },
  })
}
