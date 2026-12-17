// Builds the panel (panel/, a clarusjs app) and copies its static output to dist/panel, where the plugin serves it.
import { cpSync, rmSync } from 'node:fs'
import { createBuilder } from 'vite'

const here = (path) => new URL(path, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
await (await createBuilder({ root: here('../panel'), configFile: here('../panel/vite.config.ts'), logLevel: 'warn' })).buildApp()
rmSync(here('../dist/panel'), { recursive: true, force: true })
cpSync(here('../panel/dist/client'), here('../dist/panel'), { recursive: true })
rmSync(here('../dist/panel/.vite'), { recursive: true, force: true })
