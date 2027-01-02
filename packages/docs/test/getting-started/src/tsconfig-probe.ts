// Not shown in the guide (#2172): what getting started's tsconfig must type, checked by plain tsc in
// test/guide-check.test.ts. Server code reads process.env (Node's types), any code import.meta.env (Vite's), and a
// test's ?render import resolves through .clarusjs/render.d.ts; a bare .tscl import through .clarusjs/virtual, typed
// as the component renders (#2177).
import { render } from './pages/index.tscl?render'
import { render as page } from './pages/index.tscl'

export const api: string | undefined = process.env.API_URL
export const mode: string = import.meta.env.MODE
export const dev: boolean = import.meta.env.DEV
export const html = render()
// @ts-expect-error: a render gives HTML, not a number; an untyped (any) import would let this through
export const wrong: number = page()
