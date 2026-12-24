// createEditor() for tests: each editor made is destroyed after its test. A live view's selection timer would
// otherwise fire once the test's DOM is gone ("document is not defined", an unhandled error that fails the run).
import { afterEach } from 'vitest'
import { createEditor as create, type Editor } from '../src/core/editor.ts'

const made: Editor[] = []
afterEach(() => {
  for (const ed of made.splice(0)) ed.destroy()
})

export const createEditor: typeof create = (options) => {
  const ed = create(options)
  made.push(ed)
  return ed
}
