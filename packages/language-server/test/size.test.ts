// Size budget: the published package (bin, the bundled server, README, LICENSE). Raising it is a deliberate change
// in its own PR (AGENTS.md). Set from the first build: 509 KB packed, 2.4 MB unpacked (Volar, the HTML/CSS/Emmet
// services with their data, and the clarusjs compiler, minified).
import { execSync } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

test('size budget: the published package stays within 621 KB packed, 2.8 MB unpacked, with no dependencies', () => {
  const pkgDir = resolve(import.meta.dirname, '..')
  const [info] = JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', { cwd: pkgDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  expect(info.size, `tarball ${info.size} B`).toBeLessThanOrEqual(621 * 1024) // 621 KB (was 620), batch 99 (the needs-design fixes in the bundled compiler, #1904–#1951), approved by the maintainer, 2026-12-29: measures 635,001 B. Before: 620 KB (was 619), batch 98 (the probe-sweep fixes in the bundled compiler and check, #1887–#1976), approved by the maintainer, 2026-12-29: measures 634,780 B. Before: 619 KB (was 618), batch 96 (#824 P5: the bundled compiler's CSS line map for located CSS errors), approved by the maintainer, 2026-12-28: measures 632,863 B. 618 KB (was 616), batch 86 (#884 P2: the bundled compiler's source maps for .tscl scripts), approved by the maintainer, 2026-12-27: measures 631,092 B. 616 KB (was 612), batch 60, approved by the maintainer, 2026-12-24: measures 627,187 B: the prop rename provider (props.ts, #878). 612 KB (was 608), batch 56, approved by the maintainer, 2026-12-24: measures 622,616 B; the bundled compiler's scope resolver (free-names.ts, #1788 review). 608 KB (was 604), batch 51, approved by the maintainer, 2026-12-23: measures 618,750 B; the bundled compiler's $slots (#1779). 604 KB (was 600), batch 46, approved 2026-12-22: CI measured 615,236 B; the bundled compiler grew (layout fills to parent layouts, the context-provider check, the shared compile front)
  expect(info.unpackedSize, `unpacked ${info.unpackedSize} B`).toBeLessThanOrEqual(2.8 * 1024 * 1024)
  expect(info.files.map((f: { path: string }) => f.path).sort()).toEqual(['LICENSE', 'README.md', 'bin/clarusjs-ls.js', 'dist/bundled.json', 'dist/server.js', 'package.json'])
}, 30_000)
