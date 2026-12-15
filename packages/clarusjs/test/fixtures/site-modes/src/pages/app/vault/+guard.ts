// #1545: a guarded client route: its shell is a public file, its data is answered per request.
export const guard = ({ cookies }: { cookies: { get(name: string): string | undefined } }) =>
  cookies.get('user') ? undefined : new Response(null, { status: 303, headers: { location: '/' } })
