// Vitest's global setup: the site is built once, before any test file starts a host on it.
import { resolve } from 'node:path'
import { createBuilder } from 'vite'

export default async function build() {
  await (await createBuilder({ root: resolve(import.meta.dirname, '../site'), logLevel: 'silent' })).buildApp()
}
