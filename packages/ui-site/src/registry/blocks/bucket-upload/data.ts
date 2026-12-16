// The bucket upload block's two calls: replace both with your own. The browser asks your server to sign an upload
// (sign), then sends the file straight to the bucket with that URL (put), so the file never passes through your
// server. Signing on your server: https://clarusjs.com/guide/storage

/** Where to PUT the file, and the headers the signature covers (send exactly these). */
export type Signed = { url: string; headers: Record<string, string> }

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => (clearTimeout(timer), reject(signal.reason)), { once: true })
  })

/**
 * Asks your server for a presigned upload URL for this file. The stub makes one up: replace it with, for example,
 * `request('/api/uploads/sign', { method: 'POST', body: { name: file.name, type: file.type, size: file.size }, signal })`
 * from clarusjs/fetch, an endpoint that checks the type and size and signs a PUT for a key it picks.
 */
export async function sign(file: File, { signal }: { signal?: AbortSignal } = {}): Promise<Signed> {
  await wait(100, signal)
  return { url: `https://bucket.example.com/uploads/${crypto.randomUUID()}`, headers: { 'content-type': file.type || 'application/octet-stream' } }
}

// The files the stub has failed once (by name), so a retry of one works.
const failed = new Set<string>()

/**
 * Sends the file to the bucket, telling `onProgress` how much has gone (0 to 1). The stub pretends, a tenth at a time,
 * and fails the first try of a file whose name has "flaky" in it, so Retry has something to do. Replace it with
 * `upload(signed.url, { method: 'PUT', body: file, headers: signed.headers, signal, onProgress: ({ loaded, total }) => onProgress(total ? loaded / total : 0) })`
 * from clarusjs/fetch.
 */
export async function put(file: File, signed: Signed, { onProgress, signal }: { onProgress: (done: number) => void; signal?: AbortSignal }): Promise<void> {
  for (let tenth = 1; tenth <= 10; tenth++) {
    await wait(80, signal)
    if (tenth === 6 && /flaky/i.test(file.name) && !failed.has(file.name)) {
      failed.add(file.name)
      throw new Error('The connection dropped.')
    }
    onProgress(tenth / 10)
  }
  void signed // the real put sends to signed.url with signed.headers
}
