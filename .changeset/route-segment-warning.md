---
'clarusjs': patch
---

`clarusjs check` and the dev server warn at a page or endpoint whose file or folder name mixes a `[param]` with other text, such as `[id].task.create.ts` (#1724). Such a name is one literal segment (`/api/[id].task.create`), not a param; the warning names the folders to use instead (`[id]/task/create.ts`).
