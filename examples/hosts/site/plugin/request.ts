import type { RequestMakers } from 'clarusjs/server'

export default { visitor: ({ request }) => request.headers.get('x-visitor') ?? 'guest' } satisfies RequestMakers

declare module 'clarusjs/server' {
  interface Locals { visitor: string }
}
