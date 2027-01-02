// Not shown in the guide (#2172): what getting started's tsconfig must type, checked by plain tsc in
// test/guide-check.test.ts. Server code reads process.env (Node's types), any code import.meta.env (Vite's), and a
// test's ?render import resolves through .clarusjs/render.d.ts.
import { render } from './pages/index.tscl?render'

export const api: string | undefined = process.env.API_URL
export const mode: string = import.meta.env.MODE
export const dev: boolean = import.meta.env.DEV
export const html = render()
