// #2210: WAI-ARIA 1.3's sectionheader and sectionfooter roles (§5.4) and aria-actions (§6.7): known to lint, and typed
// by clarusjs check (its role and aria-* types come from ROLES and ARIA).
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'
import { ARIA, ROLES } from '../../src/compiler/element-attrs.ts'

test('the roles and the attribute are known', () => {
  expect(ROLES).toEqual(expect.arrayContaining(['sectionheader', 'sectionfooter']))
  expect(ARIA.actions).toBeDefined()
  const source = '<section><div role="sectionheader" aria-actions="menu">h</div><div role="sectionfooter">f</div></section>\n'
  expect(lint(source, 'x.tscl').map((m) => m.message)).toEqual([])
})
