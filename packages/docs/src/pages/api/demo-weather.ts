// The Fetching recipes' server proxy: the island fetches this route; it calls the keyed API (demo-vendor.ts here)
// with the key, which never reaches the browser, and answers with only what the page shows. A real route fetches the
// API's fixed address (https://api.weather.example/…), never one built from request.url: its host is the client's.
import type { RequestHandler } from 'clarusjs/server'
import { GET as vendor, VENDOR_KEY } from './demo-vendor.ts'

export const GET: RequestHandler = async (event) => {
  const city = new URL(event.request.url).searchParams.get('city') ?? 'Nairobi'
  const request = new Request('https://api.weather.example/v1/now?city=' + encodeURIComponent(city), {
    headers: { authorization: 'Bearer ' + VENDOR_KEY },
  })
  const res = await vendor({ ...event, request })
  if (!res.ok) return Response.json({ error: res.status === 404 ? 'No weather for that city.' : 'The weather service is down.' }, { status: 502 })
  const { temp, summary } = await res.json()
  return Response.json({ temp, summary }, { headers: { 'cache-control': 'public, max-age=300' } })
}
