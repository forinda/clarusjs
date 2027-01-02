// @vitest-environment happy-dom
// #2185: render()'s server render runs as the server's would: a resource() the component makes while its HTML is
// rendered shows its loading state and fetches nothing (the island's own, once attached, does), so a test with
// attach: false makes no requests and leaves no resource behind.
import { afterEach, expect, test, vi } from 'vitest'
import { resource } from '../../src/fetch/index.ts'
import { cleanup, render } from '../../src/testing.ts'

afterEach(cleanup)

test('a resource made during render()\'s server render shows loading and never fetches', async () => {
  const fetcher = vi.fn(async () => 'Ada')
  let made: ReturnType<typeof resource<string>> | undefined
  const component = { render: () => { made = resource(fetcher); return `<p>${made.loading ? 'loading' : made.value}</p>` } }
  const { container } = await render(component as never, { attach: false })
  for (let i = 0; i < 5; i++) await new Promise((done) => setTimeout(done, 0))
  expect(container.textContent).toBe('loading')
  expect(fetcher).not.toHaveBeenCalled()
  await made!.refetch()
  expect(fetcher).not.toHaveBeenCalled()
})

test('after render(), a resource made outside it fetches as usual', async () => {
  const component = { render: () => '<p>x</p>' }
  await render(component as never, { attach: false })
  const fetcher = vi.fn(async () => 'Ada')
  const r = resource(fetcher)
  await vi.waitFor(() => expect(r.value).toBe('Ada'))
  expect(fetcher).toHaveBeenCalledTimes(1)
})
