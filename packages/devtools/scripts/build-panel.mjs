// Builds the panel (panel/, a clarusjs app) and copies its static output to dist/panel, where the plugin serves it.
import { cpSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createBuilder } from 'vite'

const here = (path) => fileURLToPath(new URL(path, import.meta.url)) // decodes %20 and #, and gives Windows paths
await (await createBuilder({ root: here('../panel'), configFile: here('../panel/vite.config.ts'), logLevel: 'warn' })).buildApp()
rmSync(here('../dist/panel'), { recursive: true, force: true })
cpSync(here('../panel/dist/client'), here('../dist/panel'), { recursive: true })
for (const extra of ['.vite', '_headers', '.nojekyll']) rmSync(here(`../dist/panel/${extra}`), { recursive: true, force: true }) // host files, not the panel's
