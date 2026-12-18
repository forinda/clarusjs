import type { ServerMakers } from 'clarusjs/server'

export default { greeting: () => 'hello from the plugin' } satisfies ServerMakers

declare module 'clarusjs/server' {
  interface App { greeting: string }
}
