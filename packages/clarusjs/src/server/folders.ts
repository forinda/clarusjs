// The folders routes come from (#1620): page folders (pages, their endpoints, guards and layouts) and API folders
// (endpoints and guards only), each mounted at a prefix. One list, resolved from the plugin's options, read by the
// server, the build, the dev server and `clarusjs check`.

/**
 * @internal A folder of routes: `dir` from the app root, without slashes at either end; `prefix` '' or '/a/b'. `api`:
 * endpoints only. `bodyLimit`: the body limit of every endpoint in it that sets none of its own.
 */
export type Folder = { dir: string; prefix: string; api?: true; bodyLimit?: number }

/** @internal The default: src/pages, at the root. */
export const PAGES: Folder[] = [{ dir: 'src/pages', prefix: '' }]

/** @internal A test file (x.test.ts, x.spec.mjs…): in a route folder it sits next to what it tests and is never a route (#2184). */
export const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/
/** @internal The same as glob patterns under a folder, to leave out of import.meta.glob. */
export const testGlobs = (dir: string): string[] => [`!${dir}/**/*.{test,spec}.{ts,tsx,js,jsx,mts,mjs,cts,cjs}`]

/**
 * @internal The folder a file is in and its path inside it, from its path from the app root ('/src/pages/a.tscl' or
 * 'src/pages/a.tscl'). Folders don't overlap, so at most one starts it.
 */
export function folderOf(file: string, folders: Folder[] = PAGES): (Folder & { rest: string }) | undefined {
  const path = file.startsWith('/') ? file : `/${file}`
  const folder = folders.find((f) => path.startsWith(`/${f.dir}/`))
  return folder && { ...folder, rest: path.slice(folder.dir.length + 2) }
}
