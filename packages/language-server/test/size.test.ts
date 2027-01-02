// Size budget: the published package (bin, the bundled server, README, LICENSE). Raising it is a deliberate change
// in its own PR (AGENTS.md). Set from the first build: 509 KB packed, 2.4 MB unpacked (Volar, the HTML/CSS/Emmet
// services with their data, and the clarusjs compiler, minified).
import { execSync } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

test('size budget: the published package stays within 630 KB packed, 2.8 MB unpacked, with no dependencies', () => {
  const pkgDir = resolve(import.meta.dirname, '..')
  const [info] = JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', { cwd: pkgDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  expect(info.size, `tarball ${info.size} B`).toBeLessThanOrEqual(630 * 1024) // 630 KB (was 626): batch 139, the bundled compiler's audit fixes (lint rules, #2206–#2221); 643,753 B; approved by the maintainer 2027-01-02. Before: 626 KB (was 624), batch 126 (the bundled compiler reads imported <icon [map]>s, #2135; 640,313 B), approved by the maintainer 2026-12-31
  expect(info.unpackedSize, `unpacked ${info.unpackedSize} B`).toBeLessThanOrEqual(2.8 * 1024 * 1024)
  expect(info.files.map((f: { path: string }) => f.path).sort()).toEqual(['LICENSE', 'README.md', 'bin/clarusjs-ls.js', 'dist/bundled.json', 'dist/server.js', 'package.json'])
}, 30_000)
