// #2153: the entries option's problems, as `vite build` and `clarusjs check` report them on vite.config.ts.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { entryProblems } from '../../src/vite/option-checks.ts'

test('a bad name and a missing file are errors; a file in a page folder is a warning; a good one is nothing', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-entries-check-'))
  try {
    for (const f of ['src/jobs/worker.ts', 'src/pages/jobs/tick.ts']) {
      mkdirSync(resolve(root, f, '..'), { recursive: true })
      writeFileSync(resolve(root, f), '')
    }
    const problems = entryProblems(root, 'vite.config.ts', { worker: 'src/jobs/worker.ts', index: 'src/jobs/worker.ts', 'a/b': 'x.ts', gone: 'src/jobs/gone.ts', tick: './src/pages/jobs/tick.ts' }, ['src/pages'])
    expect(problems.map((p) => [p.severity, p.message.slice(0, 40)])).toEqual([
      ['error', 'entries: "index" isn\'t a name for dist/s'],
      ['error', 'entries: "a/b" isn\'t a name for dist/ser'],
      ['error', "entries: gone's file src/jobs/gone.ts do"],
      ['warning', "entries: tick's file src/pages/jobs/tick"],
    ])
    expect(problems.every((p) => p.file === 'vite.config.ts')).toBe(true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('clarusjs check reports them on the config file', async () => {
  const { check } = await import('../../src/cli/check.ts')
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-entries-cli-'))
  try {
    mkdirSync(resolve(root, 'src/pages'), { recursive: true })
    writeFileSync(resolve(root, 'src/pages/index.tscl'), '<h1>Home</h1>\n')
    const found = check({ root, noEffect: { configFile: 'vite.config.ts' }, entries: { worker: 'src/jobs/gone.ts' } })
    expect(found.diagnostics.filter((d) => d.file === 'vite.config.ts').map((d) => [d.severity, d.message])).toEqual([
      ['error', "entries: worker's file src/jobs/gone.ts doesn't exist (a path from the project root)"],
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 60_000)

// review of #2159
test('an empty path, a folder, a name that differs from index or another only in case: errors', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-entries-case-'))
  try {
    mkdirSync(resolve(root, 'src/jobs'), { recursive: true })
    writeFileSync(resolve(root, 'src/jobs/worker.ts'), '')
    const messages = (entries: Record<string, string>) => entryProblems(root, 'vite.config.ts', entries, ['src/pages']).map((p) => `${p.severity} ${p.message}`)
    expect(messages({ worker: '' })).toEqual(["error entries: worker's file  doesn't exist (a path from the project root)"])
    expect(messages({ worker: 'src/jobs' })).toEqual(["error entries: worker's file src/jobs isn't a file (a path from the project root)"])
    expect(messages({ Index: 'src/jobs/worker.ts' })[0]).toMatch(/^error entries: "Index" isn't a name/)
    expect(messages({ worker: 'src/jobs/worker.ts', Worker: 'src/jobs/worker.ts' })).toEqual(['error entries: "Worker" and "worker" differ only in case: on a disk that ignores case they are one file'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('check reports an entry\'s problems in a project with nothing else to check', async () => {
  const { check } = await import('../../src/cli/check.ts')
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-entries-empty-'))
  try {
    const found = check({ root, noEffect: { configFile: 'vite.config.ts' }, entries: { worker: 'src/jobs/gone.ts' } })
    expect(found.diagnostics.map((d) => d.message)).toContain("entries: worker's file src/jobs/gone.ts doesn't exist (a path from the project root)")
    expect(found.exitCode).toBe(1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 60_000)
