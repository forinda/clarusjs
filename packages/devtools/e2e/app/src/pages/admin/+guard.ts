// #1656: a guard for the request trace: signed out, it redirects.
export function guard({ cookies }: { cookies: { get(name: string): string | undefined } }) {
  if (!cookies.get('user')) return new Response(null, { status: 303, headers: { location: '/' } })
}
