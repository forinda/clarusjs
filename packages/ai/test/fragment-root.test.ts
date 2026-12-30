// #2100: the guidance said a component's root may be a <fragment>; one-root refuses it (CL0049), as the docs' guide
// says. It now says <fragment> groups elements inside the root, and that a root <fragment> is an error.
import { expect, test } from 'vitest'
import { guidance } from '../src/agents.ts'

test("the guidance doesn't offer a root <fragment> for a component", () => {
  expect(guidance()).not.toMatch(/component whose root is a `<fragment>` takes nothing/)
  expect(guidance()).toMatch(/a root\s+`<fragment>`[^.]*a\s+compile error \(CL0049\)/)
})

test('it says what one-root leaves out, that migrate writes with --write, and what migrate leaves (review)', () => {
  expect(guidance()).toMatch(/hidden inputs[^.]*don't count/)
  expect(guidance()).toMatch(/clarusjs migrate --write` wraps them/)
  expect(guidance()).toMatch(/`<fragment \/>`[^.]*by hand/)
})
