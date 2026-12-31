// #2120 P2: an endpoint renders a .tscl email as a whole document with renderDocument(): its <cl-head> title in the
// head, the view's and its component's CSS in one <style>, its data escaped, and no island.
import { expect, test } from '@playwright/test'

test('an endpoint renders a view as an email document, its components\' CSS in one <style>', async ({ request }) => {
  const res = await request.get('/api/demo-document?name=%3Cb%3EAda%3C%2Fb%3E&total=%2412')
  expect(res.headers()['content-type']).toBe('text/html; charset=utf-8')
  const html = await res.text()
  expect(html).toMatch(/^<!doctype html>\n<html><head><meta charset="utf-8"><title>Your receipt<\/title><style>/)
  expect(html.match(/<style>/g)).toHaveLength(1)
  const css = html.match(/<style>([^<]*)<\/style>/)![1]!
  expect(css).toContain('.email-button')
  expect(css).toContain('.receipt')
  expect(html).toContain('<h1>Thanks, &lt;b&gt;Ada&lt;/b&gt;</h1>')
  expect(html).toContain('<strong>$12</strong>')
  expect(html).toMatch(/<a class="email-button cl-c-[\w-]+" href="https:\/\/clarusjs\.com\/guide\/emails">See your order<\/a>/)
  expect(html).not.toContain('<cl-island')
  expect(html).not.toContain('cl-head')
})

test('the same view as plain text, from renderText(): no markup, data as written, the link\'s address after it', async ({ request }) => {
  const res = await request.get('/api/demo-document?name=%3Cb%3EAda%3C%2Fb%3E&total=%2412&text')
  expect(res.headers()['content-type']).toBe('text/plain; charset=utf-8')
  expect(await res.text()).toBe(
    'Thanks, <b>Ada</b>\n==================\n\nYou paid $12.\n\nSee your order (https://clarusjs.com/guide/emails)\n')
})
