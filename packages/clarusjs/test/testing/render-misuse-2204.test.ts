// @vitest-environment happy-dom
// #2204: the two common ways to misuse render() say what to do: a plain x.tscl import (the browser side, in a DOM
// test) instead of x.tscl?render, and a test with no DOM (see render-no-dom-2204.test.ts).
import { expect, test } from 'vitest'
import { render } from '../../src/testing.ts'

test('a component without render() (a plain x.tscl import) names the ?render import', async () => {
  await expect(render({ attach() {} } as never)).rejects.toThrow(/render\(\) takes a component's server side: import \* as x from '\.\/x\.tscl\?render'/)
  await expect(render(undefined as never)).rejects.toThrow(/x\.tscl\?render/)
})
