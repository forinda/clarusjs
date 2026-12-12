// A wide table scrolls sideways on a small screen (the docs theme lets it): keyboard users must be able to focus it
// to scroll it (WCAG 2.1.1; axe's scrollable-region-focusable).
import { expect, test } from 'vitest'
import markdown from '../src/index.ts'

const md = (code: string) => markdown().toTscl(code, '/a/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })

// #1169: the scrolling is a wrapper's, so the table itself keeps display: table (a frame, width: 100%).
test('a table sits in a .table-wrap that takes focus, so it can be scrolled from the keyboard', () => {
  const html = md('| a | b |\n|---|---|\n| 1 | 2 |\n')
  expect(html).toMatch(/<div class="table-wrap" tabindex="0">\s*<table>[\s\S]*<\/table>\s*<\/div>/)
})
