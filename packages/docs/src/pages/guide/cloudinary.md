---
title: "Cloudinary"
group: "Server & APIs"
order: 5
description: "Images and video in Cloudinary: the endpoint signs an upload, the browser sends the file straight to Cloudinary, and pages ask for resized copies by URL."
---

# Cloudinary {since=0.39.0}

<p class="td-lead">Cloudinary keeps your images and video and makes resized, recompressed copies on request, from the URL. As with a <a href="/guide/storage#presigned-uploads">bucket</a>, your endpoint <strong>signs</strong> the upload and the browser sends the file <strong>straight to Cloudinary</strong>, so it never passes through your server.</p>

This is a recipe, not a clarusjs package: it uses Cloudinary's own SDK (`cloudinary` on npm) in your code, so when Cloudinary changes, you change this file. Keep the credentials on the server:

```sh
CLOUDINARY_URL=cloudinary://API_KEY:API_SECRET@CLOUD_NAME # the SDK reads it; find it in Cloudinary's console
```

## Signed uploads

1. The island asks your endpoint to sign an upload.
2. The endpoint checks the visitor, picks where the file goes, and signs those parameters with your API secret. The signature covers each parameter, so the browser can't change the folder or the name.
3. The browser posts the file and the signed parameters to Cloudinary's upload API.
4. The island sends the result's `public_id` back to your endpoint, which records it.

```ts
// src/pages/api/cloudinary-sign.ts
import { defineHandler } from 'clarusjs/server'
import { v2 as cloudinary } from 'cloudinary'

export const POST = defineHandler(async () => {
  // check the visitor here: anyone who can call this can upload to your account
  const { cloud_name, api_key, api_secret } = cloudinary.config()
  const params = { timestamp: Math.round(Date.now() / 1000), folder: 'avatars', public_id: crypto.randomUUID() }
  const signature = cloudinary.utils.api_sign_request(params, api_secret!)
  return { url: `https://api.cloudinary.com/v1_1/${cloud_name}/image/upload`, fields: { ...params, api_key, signature } }
})
```

The island's part:

```ts
const signed = await request('/api/cloudinary-sign', { method: 'POST' })
const form = new FormData()
for (const [name, value] of Object.entries(signed.fields)) form.append(name, String(value))
form.append('file', file)
const res = await fetch(signed.url, { method: 'POST', body: form })
if (!res.ok) throw new Error('The upload failed.')
const { public_id, secure_url } = await res.json()
```

- **A signature lasts an hour,** from its `timestamp`; sign each upload just before it.
- **`image/upload` takes images only;** use `video/upload` for video, `raw/upload` for other files, or `auto/upload` to let Cloudinary decide.
- **Limit what's accepted** in Cloudinary's console, with an upload preset that sets the allowed formats and the largest file, and name it in the signed parameters (`upload_preset`). Cloudinary has no limit tied to one signature otherwise.
- **For progress,** send the form with [`upload()`](/reference/fetch#upload) instead of `fetch`.
- **No CORS setup:** Cloudinary's upload API accepts posts from any origin.

## Signing on Cloudflare Workers

The SDK needs Node. Where there's no Node, sign with Web Crypto: the signature is the SHA-1 of the parameters, sorted by name and joined as `name=value&…`, followed by your API secret.

```ts
async function sign(params: Record<string, string | number>, secret: string): Promise<string> {
  const text = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&') + secret
  const hash = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text))
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
```

Leave `file`, `api_key`, `resource_type` and `cloud_name` out of what you sign.

## Showing images

A delivery URL names the copy you want: `c_fill,w_320,h_320` crops to a square, `f_auto` sends the format the browser reads best (AVIF, WebP), `q_auto` picks the compression.

```ts
cloudinary.url('avatars/3f2c…', { crop: 'fill', width: 320, height: 320, fetch_format: 'auto', quality: 'auto', secure: true })
// https://res.cloudinary.com/CLOUD_NAME/image/upload/c_fill,f_auto,h_320,q_auto,w_320/avatars/3f2c…
```

Build the URL on the server and pass it to the page, or write it out in a template from the `public_id`: it's a plain address, with nothing secret in it. A `srcset` lists several widths of the same image.

## Deleting and listing

Both run on the server, with your API secret:

```ts
await cloudinary.uploader.destroy('avatars/3f2c…') // { result: 'ok' }, or 'not found'

const page = await cloudinary.api.resources({ type: 'upload', prefix: 'avatars/', max_results: 50, next_cursor: cursor })
// page.resources: [{ public_id, secure_url, bytes, width, height, created_at, … }]; page.next_cursor for the next page
```

The Admin API that lists files is rate-limited (500 calls an hour on the free plan): keep your own record of each upload's `public_id` (step 4 above), and list from it, rather than asking Cloudinary on every page view. A [media library](https://ui.clarusjs.com/blocks/media-library) shows such a list.

## In your files module

To keep Cloudinary behind the same [`files()`](/guide/storage#one-module-for-your-files) as a bucket or a disk folder, give it the same methods. Each key maps to one Cloudinary id, and its type (image, video or other) comes from its extension, so `url()` and `delete()` find the file `put()` stored:

```ts
const VIDEO = /\.(mp4|webm|mov)$/i
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg)$/i
// One id per key, never two keys to one id: "_" is written "__" and "." is written "_d"
const asset = (key: string) => ({
  public_id: key.replace(/[_.]/g, (c) => (c === '_' ? '__' : '_d')),
  resource_type: VIDEO.test(key) ? 'video' : IMAGE.test(key) ? 'image' : 'raw',
})

function media(): Store {
  return {
    async put(key, file) {
      const bytes = Buffer.from(await file.arrayBuffer())
      await new Promise((done, fail) => cloudinary.uploader.upload_stream(asset(key), (err) => (err ? fail(err) : done(null))).end(bytes))
    },
    url: (key) => {
      const { public_id, resource_type } = asset(key)
      return cloudinary.url(public_id, { resource_type, secure: true, ...(resource_type === 'raw' ? {} : { fetch_format: 'auto', quality: 'auto' }) })
    },
    async delete(key) {
      const { public_id, resource_type } = asset(key)
      await cloudinary.uploader.destroy(public_id, { resource_type })
    },
  }
}
```

That sends the file through your server, against its body limit; the signed upload above keeps large files off it.
