// The simulated bucket's signing: an HMAC over the method, key, type, size and expiry, as S3's presigned URLs carry one.
// A helper module under src/pages (no method exported), so not an endpoint.
// DEMO_BUCKET_SECRET when set; else a random key for this process, never one written in the repository (the demo's
// bucket lives in this process's memory anyway, so signing and uploading happen in the same one).
const secret = process.env.DEMO_BUCKET_SECRET ? new TextEncoder().encode(process.env.DEMO_BUCKET_SECRET) : crypto.getRandomValues(new Uint8Array(32))
const hmac = () => crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
const message = (method: string, key: string, type: string, size: number, expires: number) => new TextEncoder().encode(`${method}\n${key}\n${type}\n${size}\n${expires}`)

export async function sign(method: string, key: string, type: string, size: number, expires: number): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', await hmac(), message(method, key, type, size, expires))
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Whether `sig` signs these: crypto.subtle.verify compares in constant time, unlike `===`. */
export async function verify(sig: string, method: string, key: string, type: string, size: number, expires: number): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(sig)) return false
  const bytes = new Uint8Array(sig.match(/../g)!.map((h) => parseInt(h, 16)))
  return crypto.subtle.verify('HMAC', await hmac(), bytes, message(method, key, type, size, expires))
}
