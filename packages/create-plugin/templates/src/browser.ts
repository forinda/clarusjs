// @file-kind provide
// Browser values: each made on first read of app.<key> from clarusjs/runtime, in an event handler or under
// if (browser); the server render reading one is an error. env is import.meta.env, as Vite gives it (strings).
import type { BrowserMakers } from 'clarusjs/runtime'

export default {
  __ID__: ({ env }) => ({ mode: env.MODE ?? 'production' }),
} satisfies BrowserMakers
