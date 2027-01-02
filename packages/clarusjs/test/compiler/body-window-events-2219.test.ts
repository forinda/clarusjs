// #2219: window's own events (hashchange, popstate, pageshow…) never reach <body>'s listeners: only body's on…
// attributes forward to window (WHATWG §8.1.8.2), and the runtime uses addEventListener. The compiler and lint say so.
import { expect, test } from 'vitest'
import { compile, lint } from '../../src/compiler/index.ts'

const message = '(hashchange) on <body> never fires: the browser sends hashchange to window, not to <body>. Add the listener to window in the script, see https://clarusjs.com/guide/events#the-window-and-the-document'

test('lint', () => {
  const source = '<body (hashchange)="x()" (popstate)="x()" (pageshow)="x()" (unload)="x()" (click)="x()"><p>x</p></body>\n'
  const got = lint(source, 'src/pages/index.tscl').filter((m) => m.rule === 'event-name').map((m) => m.message)
  expect(got).toHaveLength(4)
  expect(got[0]).toBe(message)
  expect(got[3]).toContain('(unload) on <body> never fires')
})

test('the compiler warns too, and not on another element', () => {
  const src = '<script>\n  let n = state(0)\n</script>\n<body (hashchange)="n++"><div (storage)="n++">{{ n }}</div></body>\n'
  const { warnings } = compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' })
  expect(warnings.map((w) => w.message)).toEqual([`x.tscl:4:7 ${message}`])
})
