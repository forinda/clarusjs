import { expect, test } from 'vitest'
import { render } from './index.tscl'

test('the home page says hello', async () => {
  expect(await render()).toContain('Hello</h1>')
})
