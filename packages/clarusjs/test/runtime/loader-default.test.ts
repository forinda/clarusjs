// @vitest-environment happy-dom
// The default loader, in a file of its own: attachAll(root, load) keeps the last load it was given.
import { expect, test, vi } from 'vitest'
import { attachAll } from '../../src/runtime/loader.ts'

test('review (#928): the default loader imports the URL the origin check approved, resolved against the page', async () => {
  // //host/w.js resolved against the loader's URL could name another scheme (an https asset origin under an http page)
  document.body.innerHTML = `<cl-island c="w" src="//${location.host}/w.js" p="{}"></cl-island>`
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document)
  const message = String(error.mock.calls[0]?.[1])
  // Node imports only file: and data: URLs, so the import fails, but it was asked for the page's scheme (http:), not
  // the scheme-relative specifier resolved against the loader's (file:) URL
  expect(message).toContain(`'${location.protocol}'`)
  expect(message).not.toContain(`//${location.host}/w.js`)
  error.mockRestore()
})
