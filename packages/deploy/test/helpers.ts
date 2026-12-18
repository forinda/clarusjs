// Shared by the adapter tests: a throwaway app with clarusjs installed, and HTML without its scope classes.
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

export const unscoped = (html: string) => html.replace(/ class="cl-c-[\w-]+"/g, '').replace(/ cl-c-[\w-]+(?=[" ])/g, '')
export const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }

/** A temp app with these files and clarusjs in its node_modules. */
export function site(files: Record<string, string>, prefix = 'clarus-deploy-'): string {
  const root = mkdtempSync(resolve(tmpdir(), prefix))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(realpathSync(resolve(import.meta.dirname, '../node_modules/clarusjs')), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
