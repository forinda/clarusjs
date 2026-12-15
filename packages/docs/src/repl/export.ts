// The playground's code as a ready-to-run Vite project (#1390): the files, and a .zip of them to download.
import clarus from '../../../clarusjs/package.json' with { type: 'json' }
import docs from '../../package.json' with { type: 'json' }
import editor from '../../../editor/package.json' with { type: 'json' }
import { EDITOR_MODULES } from './prepare.ts'

/** The project: the component as its only page (with styles.css), clarusjs and Vite, and how to run it. */
export function projectFiles(app: string, styles: string): Record<string, string> {
  const pkg = {
    name: 'clarusjs-playground',
    private: true,
    type: 'module',
    scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
    dependencies: { clarusjs: '^' + clarus.version, ...editorDeps(app) },
    devDependencies: { vite: docs.devDependencies.vite },
  }
  return {
    'package.json': JSON.stringify(pkg, null, 2) + '\n',
    'vite.config.ts': "import { defineConfig } from 'vite'\nimport clarusjs from 'clarusjs/vite'\n\nexport default defineConfig({ plugins: [clarusjs()] })\n",
    'src/pages/index.tscl': "@import '../styles.css'\n" + app,
    'src/styles.css': styles,
    'README.md':
      '# clarusjs playground\n\nFrom the [clarusjs playground](https://clarusjs.com/repl). Needs Node 22.12 or later.\n\n```sh\nnpm install\nnpm run dev\n```\n\n`src/pages/index.tscl` is the page at `/`; add pages next to it. See [Getting started](https://clarusjs.com/guide/getting-started).\n',
    '.gitignore': 'node_modules\ndist\n',
  }
}

/** The editor and the ProseMirror modules the code imports, at the versions the editor uses. */
function editorDeps(app: string): Record<string, string> {
  const deps: Record<string, string> = {}
  const pm = editor.dependencies as Record<string, string>
  // Only the modules the playground runs (EDITOR_MODULES), at the editor's own versions: a name from shared code never
  // reaches package.json (a made-up `prosemirror-…` would be installed from npm by whoever runs it).
  for (const [, name] of app.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
    if (!EDITOR_MODULES.includes(name!)) continue
    // @clarusjs/editor/pm (ProseMirror, re-exported) comes with the editor
    const dep = name === '@clarusjs/editor/pm' ? '@clarusjs/editor' : name!
    const version = dep === '@clarusjs/editor' ? '^' + editor.version : pm[dep]
    if (version) deps[dep] = version
  }
  return deps
}

// CRC-32 (IEEE), as zip needs for each file.
const table = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff
  for (const b of bytes) c = table[(c ^ b) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** A .zip of `files` (path → text), stored without compression: a project of a few KB needs none. */
export function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const [path, text] of Object.entries(files)) {
    const name = enc.encode(path)
    const data = enc.encode(text)
    const crc = crc32(data)
    // flags 0x0800: the name is UTF-8.
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, name.length, true)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(4, 20, true)
    entry.setUint16(6, 20, true)
    entry.setUint16(8, 0x0800, true)
    entry.setUint32(16, crc, true)
    entry.setUint32(20, data.length, true)
    entry.setUint32(24, data.length, true)
    entry.setUint16(28, name.length, true)
    entry.setUint32(42, offset, true)
    parts.push(new Uint8Array(local.buffer), name, data)
    central.push(new Uint8Array(entry.buffer), name)
    offset += 30 + name.length + data.length
  }
  const size = central.reduce((n, p) => n + p.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, Object.keys(files).length, true)
  end.setUint16(10, Object.keys(files).length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  const all = [...parts, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of all) {
    out.set(p, at)
    at += p.length
  }
  return out
}
