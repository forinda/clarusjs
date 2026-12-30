// #2100: the guidance said a component's root may be a <fragment>; one-root refuses it (CL0049), as the docs' guide
// says. It now says <fragment> groups elements inside the root, and that a root <fragment> is an error.
import { expect, test } from 'vitest'
import { guidance } from '../src/agents.ts'

test("the guidance doesn't offer a root <fragment> for a component", () => {
  expect(guidance()).not.toMatch(/component whose root is a `<fragment>` takes nothing/)
  expect(guidance()).toMatch(/a root `<fragment>`[^.]*a compile error \(CL0049\)/)
})
