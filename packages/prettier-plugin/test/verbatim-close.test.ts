// #2020: found by the second audit sweep (#2071).
import { format } from 'prettier'
import { compile } from 'clarusjs/compiler'
import { expect, test } from 'vitest'
import * as plugin from '../src/index.ts'

const fmt = (text: string, options = {}) => format(text, { parser: 'tscl', plugins: [plugin], ...options })
const server = (src: string) => compile(src, { file: 'x.tscl', target: 'server' }).code

test('#2020 verbatim: a verbatim element followed by a component keeps its meaning (closing tag not split)', async () => {
  const src = `<div class="td-sample install"><code verbatim>pnpm add clarusjs && pnpm add -D vite</code><copy-button attach="interaction" [label]="'install'" /> <code>pnpm dev</code></div>\n`
  const out = await fmt(src)
  // A closing tag laid out as </code\n  > still ends the verbatim element
  expect(server(out)).toContain('<copy-button')
})

test('#2020 verbatim: a valid file with a verbatim element followed by a component formats (no parse error)', async () => {
  const src = `<div class="td-sample install"><code verbatim>pnpm add clarusjs && pnpm add -D vite</code><copy-button attach="interaction" [label]="'install'" /><p>Then run <code>pnpm dev</code>.</p></div>\n`
  await expect(fmt(src)).resolves.toBeTypeOf('string')
})
