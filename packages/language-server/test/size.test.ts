// Size budget: the published package (bin, the bundled server, README, LICENSE). Raising it is a deliberate change
// in its own PR (AGENTS.md). Set from the first build: 509 KB packed, 2.4 MB unpacked (Volar, the HTML/CSS/Emmet
// services with their data, and the clarusjs compiler, minified).
import { execSync } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

test('size budget: the published package stays within 624 KB packed, 2.8 MB unpacked, with no dependencies', () => {
  const pkgDir = resolve(import.meta.dirname, '..')
  const [info] = JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', { cwd: pkgDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  expect(info.size, `tarball ${info.size} B`).toBeLessThanOrEqual(624 * 1024) // 624 KB (was 622), batch 116 (the bundled compiler's related places and fixes, and the quick fix, #2076; 637 B over), approved by the maintainer 2026-12-30. Was 622 KB (621), batch 108 (the bundled compiler's error codes, #2076), approved by the maintainer 2026-12-30
  expect(info.unpackedSize, `unpacked ${info.unpackedSize} B`).toBeLessThanOrEqual(2.8 * 1024 * 1024)
  expect(info.files.map((f: { path: string }) => f.path).sort()).toEqual(['LICENSE', 'README.md', 'bin/clarusjs-ls.js', 'dist/bundled.json', 'dist/server.js', 'package.json'])
}, 30_000)
