// The forms split: the steps code is its own module (clarusjs/forms/steps). A client module that connects an engine
// ([engine]) to a template with steps (data-cl-step) imports it, so it loads with the island; one without steps doesn't.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const client = (template: string) => compile(`<script>\n  import { form } from 'clarusjs/forms'\n  const f = form(state({ name: '' }))\n</script>\n${template}`, { file: 'signup-form.tscl', target: 'client' }).code
const STEPS = "import 'clarusjs/forms/steps'"

test('an [engine] template with a data-cl-step section imports the steps module', () => {
  expect(client('<form [engine]="f"><fieldset id="a" data-cl-step><input [(value)]="f.values.name" /></fieldset></form>\n')).toContain(STEPS)
  // on a component's tag, a step whose root is the child's
  expect(compile("@import part from './name-part.tscl'\n<script>\n  import { form } from 'clarusjs/forms'\n  const f = form(state({ name: '' }))\n</script>\n<form [engine]=\"f\"><name-part id=\"a\" data-cl-step /></form>\n", { file: 'signup-form.tscl', target: 'client' }).code).toContain(STEPS)
})

test('an [engine] template without steps, or steps without an engine, leaves it out', () => {
  expect(client('<form [engine]="f"><input [(value)]="f.values.name" /></form>\n')).not.toContain(STEPS)
  expect(client('<fieldset id="a" data-cl-step><input [(value)]="f.values.name" /></fieldset>\n')).not.toContain(STEPS)
})
