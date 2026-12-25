// @vitest-environment happy-dom
// The forms split: steps that came from elsewhere (no island imported clarusjs/forms/steps): the engine loads the
// steps module itself, then shows one step at a time as it would have.
import { expect, test, vi } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
import { scope, state } from '../../src/runtime/signals.ts'

test('a form with steps, connected without the steps module, loads it and shows the first step', async () => {
  history.replaceState(null, '', '/signup')
  document.body.innerHTML = `<form data-cl-form="0">
  <fieldset id="details" data-cl-step><input required data-cl-path="name" value="Ada"></fieldset>
  <fieldset id="plan" data-cl-step><input data-cl-path="plan"></fieldset>
</form>`
  const f = form(state({ name: 'Ada', plan: '' }))
  scope(() => connect(document.body, 0, () => f))
  await vi.waitFor(() => expect(document.getElementById('plan')!.hidden).toBe(true))
  expect(f.step).toBe('details')
  expect(document.querySelector('form')!.hasAttribute('data-cl-steps')).toBe(true)
  expect(await f.next()).toBe(true)
  expect(f.step).toBe('plan')
})
