// The testing guide's views example (/guide/testing#views, #2194): code that renders a view by name (an email, say)
// runs in Vitest once loadViews() has filled the views a built server would have.
import { expect, test, vi } from 'vitest'
import { render } from 'clarusjs/views'
import { loadViews } from 'clarusjs/testing'

test('renders a view by its name', async () => {
  await loadViews()
  expect(await render('emails/welcome-mail', { name: 'Ada' })).toContain('Welcome, Ada')
})

// Vitest leaves CSS out by default (css: false), so a view's <style> comes back empty: said, not silent (#2194)
test('renderDocument() says when Vitest left the view\'s CSS out', async () => {
  const { renderDocument } = await import('clarusjs/views')
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await loadViews()
  const html = await renderDocument('emails/welcome-mail', { name: 'Ada' })
  expect(html).not.toContain('<style>')
  expect(warn.mock.calls.map((c) => String(c[0]))).toContainEqual(expect.stringContaining("emails/welcome-mail's CSS came back empty"))
  warn.mockRestore()
})
