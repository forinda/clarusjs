// #2120: an endpoint renders an EJS email through the site's engine (src/engines/ejs.ts): its data, escaped; an
// include and the include inside it, read through load() in the built server.
import { expect, test } from '@playwright/test'

test('an endpoint renders an EJS view: data escaped, nested includes read', async ({ request }) => {
  const res = await request.get('/api/demo-email?name=%3Cb%3EAda%3C%2Fb%3E&plan=Pro')
  expect(res.headers()['content-type']).toBe('text/html; charset=utf-8')
  const html = await res.text()
  expect(html).toContain('<h1>Welcome, &lt;b&gt;Ada&lt;/b&gt;</h1>')
  expect(html).toContain("You're on the <strong>Pro</strong> plan.")
  expect(html).toContain('<footer><p>The clarusjs team</p>')
})

test('the email\'s templates aren\'t files of the built site', async ({ request }) => {
  for (const path of ['/emails/welcome.ejs', '/src/emails/welcome.ejs']) expect((await request.get(path)).status()).toBe(404)
})
