// #2162: an endpoint answers at once, and the work it hands to waitUntil() ends after the answer, on the server.
import { expect, test } from '@playwright/test'

test('waitUntil(): the answer comes first, the work ends after it', async ({ request, baseURL }) => {
  const res = await request.post('/api/demo-later', { headers: { origin: new URL(baseURL!).origin } })
  const { id, done } = await res.json()
  expect(done).toBe(false) // answered before the work ended
  await expect.poll(async () => (await (await request.get(`/api/demo-later?id=${id}`)).json()).done).toBe(true)
})
