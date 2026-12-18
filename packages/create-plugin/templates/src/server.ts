// @file-kind provide
// Server values: each made on first read of app.<key> and kept for the process. Typed by the App declaration in
// index.ts. The context has env (process.env, with this plugin's parsed env values over it) and mode.
import type { ServerMakers } from 'clarusjs/server'

export default {
  __ID__: ({ env }) => ({ greeting: String(env.__ENV___GREETING ?? 'hello') }),
} satisfies ServerMakers

// Its type in every app that uses the plugin: clarusjs writes .clarusjs/plugins.d.ts, importing this module.
declare module 'clarusjs/server' {
  interface App { __ID__: { greeting: string } }
}
