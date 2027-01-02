// #2199: render() and rerender() from clarusjs/testing take the props the component's render takes, so a wrong or
// unknown prop is a type error (as `counter.render({ start: 'x' })` is), not a test that renders nonsense.
import { resolve } from 'node:path'
import ts from 'typescript6' // TypeScript 7 has no JavaScript API yet
import { expect, test } from 'vitest'

const here = resolve(import.meta.dirname, '__render-2199.ts').split('\\').join('/')
const source = `import { render } from '../../src/testing.ts'
declare const counter: { render(props: { start?: number }, slots?: { default?: string }, options?: { class?: string }): string }
declare const loose: { render(props?: object): string }
export async function ok() {
  const r = await render(counter, { props: { start: 1 } })
  await r.rerender({ start: 2 })
  await render(counter)
  await render(loose, { props: { anything: 1 } })
}
export async function wrong() {
  await render(counter, { props: { start: 'not a number' } })
  await render(counter, { props: { nope: 1 } })
  const r = await render(counter)
  await r.rerender({ start: 'x' })
}
`

function diagnostics(): { line: number; code: number }[] {
  const options: ts.CompilerOptions = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true, lib: ['lib.es2023.d.ts', 'lib.dom.d.ts'], types: [] }
  const host = ts.createCompilerHost(options)
  const { getSourceFile, fileExists, readFile } = host
  host.getSourceFile = (f, v, ...rest) => (f === here ? ts.createSourceFile(f, source, v) : getSourceFile.call(host, f, v, ...rest))
  host.fileExists = (f) => f === here || fileExists.call(host, f)
  host.readFile = (f) => (f === here ? source : readFile.call(host, f))
  const program = ts.createProgram([here], options, host)
  const file = program.getSourceFile(here)!
  return ts.getPreEmitDiagnostics(program, file).map((d) => ({ line: file.getLineAndCharacterOfPosition(d.start!).line + 1, code: d.code }))
}

test('props are typed by the component: the right ones pass, wrong and unknown ones are errors', () => {
  const lines = diagnostics().map((d) => d.line)
  expect(lines.filter((l) => l <= 9)).toEqual([])
  expect([...new Set(lines)].sort((a, b) => a - b)).toEqual([11, 12, 14])
}, 60_000)
