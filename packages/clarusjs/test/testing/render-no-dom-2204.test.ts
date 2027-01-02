// #2204: render() in a test with no DOM (Vitest's node environment) says how to get one. (The regex brackets an [e]: Vitest reads that comment anywhere in a file.)
import { expect, test } from 'vitest'
import { render } from '../../src/testing.ts'

test('render() without a DOM names the environment comment', async () => {
  await expect(render({ render: () => '<p>x</p>' })).rejects.toThrow(/render\(\) needs a DOM: put \/\/ @vitest-[e]nvironment happy-dom on the test file's first line/)
})
