---
title: "Bucket upload"
group: "Blocks"
order: 25
description: "Files sent straight to storage with a presigned PUT, each with its own progress, Cancel and Retry, and calls you replace."
layout: "/src/layouts/wide.tscl"
---

# Bucket upload

<block-view name="bucket-upload">

<iframe src="/view/bucket-upload" title="Bucket upload preview" loading="lazy" style="height: 560px"></iframe>

<<< ../../registry/blocks/bucket-upload/bucket-upload.tscl

<<< ../../registry/blocks/bucket-upload/data.ts

<<< ../../registry/card.tscl

<<< ../../registry/file-upload.tscl

<<< ../../registry/progress.tscl

<<< ../../registry/button.tscl

</block-view>

## Use it

Copy `bucket-upload.tscl` into `src/pages/` (as `uploads.tscl`), `data.ts` beside it, and the components it imports into `src/components/ui/`. Each file is sent as soon as it's dropped or picked: `sign()` asks your server for a presigned URL, then `put()` sends the file straight to the bucket with it, so it never passes through your server. Both are stubs here (a file with "flaky" in its name fails once, to show Retry). Replace them with your own:

```ts
// data.ts
import { request, upload } from 'clarusjs/fetch'

export const sign = (file: File, { signal }: { signal?: AbortSignal } = {}) =>
  request<Signed>('/api/uploads/sign', { method: 'POST', body: { name: file.name, type: file.type, size: file.size }, signal })

export const put = (file: File, signed: Signed, { onProgress, signal }: { onProgress: (done: number) => void; signal?: AbortSignal }) =>
  upload(signed.url, { method: 'PUT', body: file, headers: signed.headers, signal, onProgress: ({ loaded, total }) => onProgress(total ? loaded / total : 0) })
```

The endpoint checks the file's type and size, picks the key itself and signs a `PUT` for it: see [Storage](https://clarusjs.com/guide/storage) for signing with S3, R2 and the others, and checking the upload afterwards.

<needs name="bucket-upload" />
