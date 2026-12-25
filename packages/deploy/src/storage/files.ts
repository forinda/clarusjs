// Files (#1799): where an app keeps uploaded files, by key. cpanelStorage()'s disk folder implements it; so can a
// bucket of your own (#1812, the Storage guide's recipe). Types only: published as @clarusjs/deploy/storage.

/** What `put()` takes: bytes, text, a Blob (a `File` from a form) or a stream. */
export type Body = Uint8Array | ArrayBuffer | Blob | ReadableStream<Uint8Array> | string

/** One stored file. `contentType` comes from the key's extension. */
export type FileInfo = { key: string; size: number; lastModified: Date; contentType: string }

/** A page of `list()`: pass `cursor` back for the next; none on the last page. */
export type ListPage = { files: FileInfo[]; cursor?: string }

/** Bytes `start` to `end`, both included, as in `Range: bytes=start-end`. */
export type ByteRange = { start?: number; end?: number }

/** Where an app keeps uploaded files. */
export interface Files {
  /** Store `body` under `key`, replacing what was there. */
  put(key: string, body: Body): Promise<void>
  /** The bytes under `key`, or `null` when there are none. */
  get(key: string): Promise<Uint8Array | null>
  /** The file as a stream (only `range`'s bytes, with one), or `null` when missing. */
  getStream(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array> | null>
  stat(key: string): Promise<FileInfo | null>
  exists(key: string): Promise<boolean>
  /** Remove `key`; one that isn't there is not an error. */
  delete(key: string): Promise<void>
  /** Files whose key starts with `prefix`, in key order, `limit` (default 1000) at a time. */
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<ListPage>
  /** The address a browser loads `key` from: `baseUrl` and the key. */
  url(key: string): string
  /**
   * The file as a response to `request`: its type, `Range` support, and headers that keep it from running as your site
   * (`nosniff`, `Content-Security-Policy: sandbox`, HTML, SVG and XML as downloads). 404 when missing.
   */
  respond(key: string, request: Request): Promise<Response>
}
