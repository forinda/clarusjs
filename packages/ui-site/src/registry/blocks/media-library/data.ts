// The media library block's three calls: replace them with your own. list() pages through the files your server keeps,
// upload() sends one (with progress), remove() deletes one. Keeping files on your server, a bucket or Cloudinary:
// https://clarusjs.com/guide/storage

/** One stored file, as your server lists it. */
export type Media = { key: string; name: string; url: string; size: number; type: string }
/** A page of files: pass `cursor` back for the next; none on the last page. */
export type Page = { files: Media[]; cursor?: string }

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => (clearTimeout(timer), reject(signal.reason)), { once: true })
  })

// The stub's files: pictures drawn as SVG, and two documents.
const swatch = (hue: number) =>
  'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 62%)"/><stop offset="1" stop-color="hsl(${hue + 40} 70% 42%)"/></linearGradient></defs><rect width="160" height="120" fill="url(#g)"/><circle cx="118" cy="34" r="14" fill="#fff" fill-opacity=".6"/><path d="M0 120 50 62l30 30 22-20 58 48z" fill="#000" fill-opacity=".22"/></svg>`)
const names = ['harbour', 'meadow', 'dune', 'glacier', 'canyon', 'orchard', 'lagoon', 'summit', 'prairie', 'reef', 'delta', 'grove']
let stored: Media[] = (<Media[]>[
  ...names.map((n, i) => ({ key: `media/${n}.svg`, name: `${n}.svg`, url: swatch(i * 30), size: 18_000 + i * 2_311, type: 'image/svg+xml' })),
  { key: 'media/brand-guide.pdf', name: 'brand-guide.pdf', url: '#', size: 2_400_000, type: 'application/pdf' },
  { key: 'media/prices.csv', name: 'prices.csv', url: '#', size: 4_200, type: 'text/csv' },
]).sort((a, b) => (a.key < b.key ? -1 : 1)) // in key order, as app.files.list() answers

/**
 * A page of your files, in key order: `cursor` is the last key of the page before. The stub serves its own, eight at a
 * time. Replace it with, for example, `request(cursor ? `/api/media?${new URLSearchParams({ cursor })}` : '/api/media', { signal })`
 * from clarusjs/fetch, an endpoint answering
 * `app.files.list({ prefix: 'media/', cursor, limit: 24 })` with each file's url.
 */
export async function list({ cursor, signal }: { cursor?: string; signal?: AbortSignal } = {}): Promise<Page> {
  await wait(150, signal)
  // the files after the cursor's key, which needn't still exist (a file deleted since is no gap and no repeat)
  const after = cursor === undefined ? stored : stored.filter((m) => m.key > cursor)
  const files = after.slice(0, 8)
  return after.length > 8 ? { files, cursor: files[files.length - 1]!.key } : { files }
}

/**
 * Sends a file, telling `onProgress` how much has gone (0 to 1), and answers with the stored file. The stub keeps it
 * in this page only. Replace it with `upload('/api/media', { method: 'POST', body: form, signal, onProgress })` from
 * clarusjs/fetch, to an endpoint that checks the file, picks its key and stores it (`app.files.put(key, file)`).
 */
export async function upload(file: File, { onProgress, signal }: { onProgress: (done: number) => void; signal?: AbortSignal }): Promise<Media> {
  for (let tenth = 1; tenth <= 10; tenth++) {
    await wait(60, signal)
    onProgress(tenth / 10)
  }
  const media = { key: `media/${crypto.randomUUID()}-${file.name}`, name: file.name, url: file.type.startsWith('image/') ? URL.createObjectURL(file) : '#', size: file.size, type: file.type }
  stored = [...stored, media].sort((a, b) => (a.key < b.key ? -1 : 1))
  return media
}

/** Deletes a file. Replace it with `request('/api/media', { method: 'DELETE', body: { key } })`, an endpoint that checks the visitor may, then `app.files.delete(key)`. */
export async function remove(key: string): Promise<void> {
  await wait(120)
  stored = stored.filter((m) => m.key !== key)
}
