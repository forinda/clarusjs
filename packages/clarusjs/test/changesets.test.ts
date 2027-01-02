// Pending changesets name packages that changesets will release. A changeset for a private package (the VS Code
// extension, the docs site) is never consumed: changesets 3 skips private packages (privatePackages.version is false),
// so the file stays, and the release workflow keeps opening empty "version packages" PRs instead of publishing.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { compatProblems } from './api/compat.ts'

const root = resolve(import.meta.dirname, '../../..')

test('every pending changeset names a published workspace package', () => {
  const packages = new Map<string, boolean>()
  for (const dir of ['packages', 'examples']) {
    for (const name of readdirSync(resolve(root, dir))) {
      try {
        const pkg = JSON.parse(readFileSync(resolve(root, dir, name, 'package.json'), 'utf8')) as { name: string; private?: boolean }
        packages.set(pkg.name, pkg.private === true)
      } catch {
        // not a package
      }
    }
  }
  const problems: string[] = []
  for (const file of readdirSync(resolve(root, '.changeset')).filter((f) => f.endsWith('.md') && f !== 'README.md')) {
    const front = readFileSync(resolve(root, '.changeset', file), 'utf8').match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ''
    for (const [, name] of front.matchAll(/^\s*['"]?([^'":]+)['"]?\s*:/gm)) {
      if (!packages.has(name!)) problems.push(`${file}: ${name} isn't a workspace package`)
      else if (packages.get(name!)) problems.push(`${file}: ${name} is private (release it by hand; changesets never consumes this)`)
    }
  }
  expect(problems).toEqual([])
})

// RELEASE.md, Versioning: a breaking change is a minor before 1.0 and a major from 1.0, never a patch; one to an
// experimental export, marked **Breaking (experimental)**, may be a minor after 1.0.
function breakingProblems(files: [string, string][], versions: Map<string, string>): string[] {
  const problems: string[] = []
  for (const [file, text] of files) {
    const [, front = '', body = ''] = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? []
    // A stable **Breaking** (not "**Breaking (experimental)**") needs a major from 1.0, even next to an experimental one.
    // #2193: one label for a break; the two the changelog also used say it differently, and nothing checked them
    const other = /\*\*(Behaviou?r change|HTML contract change)\b/i.exec(body)
    if (other) problems.push(`${file}: "${other[1]}" is a break: label it **Breaking:** (RELEASE.md, What breaks)`)
    const stable = /\*\*Breaking(?! \(experimental\))\b/.test(body)
    if (!stable && !/\*\*Breaking \(experimental\)/.test(body)) continue
    for (const [, name, bump] of front.matchAll(/^\s*['"]?([^'":]+)['"]?\s*:\s*['"]?(\w+)['"]?/gm)) {
      const major = Number(versions.get(name!)?.split('.')[0] ?? 0)
      const need = major >= 1 && stable ? 'major' : 'minor'
      if (need === 'major' ? bump !== 'major' : bump === 'patch') problems.push(`${file}: a Breaking change to ${name} ${versions.get(name!)} is a ${need}, not a ${bump}`)
    }
  }
  return problems
}

test('a Breaking changeset bumps minor before 1.0 and major from 1.0', () => {
  const versions = new Map<string, string>()
  for (const dir of ['packages', 'examples']) {
    for (const name of readdirSync(resolve(root, dir))) {
      try {
        const pkg = JSON.parse(readFileSync(resolve(root, dir, name, 'package.json'), 'utf8')) as { name: string; version: string }
        versions.set(pkg.name, pkg.version)
      } catch {
        // not a package
      }
    }
  }
  const files = readdirSync(resolve(root, '.changeset')).filter((f) => f.endsWith('.md') && f !== 'README.md')
    .map((f): [string, string] => [f, readFileSync(resolve(root, '.changeset', f), 'utf8')])
  expect(breakingProblems(files, versions)).toEqual([])
  const one = (bump: string) => [['x.md', `---\n'clarusjs': ${bump}\n---\n\n**Breaking:** gone.\n`]] as [string, string][]
  expect(breakingProblems(one('patch'), new Map([['clarusjs', '0.42.0']]))).toEqual(['x.md: a Breaking change to clarusjs 0.42.0 is a minor, not a patch'])
  expect(breakingProblems(one('minor'), new Map([['clarusjs', '0.42.0']]))).toEqual([])
  expect(breakingProblems(one('minor'), new Map([['clarusjs', '1.0.0']]))).toEqual(['x.md: a Breaking change to clarusjs 1.0.0 is a major, not a minor'])
  expect(breakingProblems(one('major'), new Map([['clarusjs', '1.2.0']]))).toEqual([])
  const exp = (bump: string) => [['y.md', `---\n'clarusjs': ${bump}\n---\n\n**Breaking (experimental):** changed.\n`]] as [string, string][]
  expect(breakingProblems(exp('minor'), new Map([['clarusjs', '1.2.0']]))).toEqual([])
  expect(breakingProblems(exp('patch'), new Map([['clarusjs', '1.2.0']]))).toEqual(['y.md: a Breaking change to clarusjs 1.2.0 is a minor, not a patch'])
  // #1881 review: what @changesets/parse also reads: CRLF lines and quoted YAML values; and a stable Breaking marker
  // next to an experimental one still needs a major.
  const v = new Map([['clarusjs', '1.2.0']])
  expect(breakingProblems([['crlf.md', "---\r\n'clarusjs': minor\r\n---\r\n\r\n**Breaking:** gone.\r\n"]], v)).toEqual(['crlf.md: a Breaking change to clarusjs 1.2.0 is a major, not a minor'])
  expect(breakingProblems([['q.md', `---\n"clarusjs": "minor"\n---\n\n**Breaking:** gone.\n`]], v)).toEqual(['q.md: a Breaking change to clarusjs 1.2.0 is a major, not a minor'])
  // #2193: the other labels are refused, whatever the bump
  expect(breakingProblems([['b.md', `---\n'clarusjs': minor\n---\n\n**Behaviour change:** resource() refetches.\n`]], new Map([['clarusjs', '0.48.0']]))).toEqual(['b.md: "Behaviour change" is a break: label it **Breaking:** (RELEASE.md, What breaks)'])
  expect(breakingProblems([['h.md', `---\n'clarusjs': minor\n---\n\n**HTML contract change:** a marker.\n`]], new Map([['clarusjs', '0.48.0']]))).toEqual(['h.md: "HTML contract change" is a break: label it **Breaking:** (RELEASE.md, What breaks)'])
  expect(breakingProblems([['both.md', `---\n'clarusjs': minor\n---\n\n**Breaking (experimental):** a.\n\n**Breaking:** b.\n`]], v)).toEqual(['both.md: a Breaking change to clarusjs 1.2.0 is a major, not a minor'])
})

// #2192, RELEASE.md (Versioning): a patch only fixes. When the public API (test/api's pins) differs from the one last
// released (test/api/released/, kept by `changeset:version`), a pending changeset gives clarusjs a minor or a major.
export function apiBumpProblems(changed: string[], files: [string, string][]): string[] {
  if (!changed.length) return []
  const bumps = files.flatMap(([, text]) => {
    const front = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ''
    return [...front.matchAll(/^\s*['"]?clarusjs['"]?\s*:\s*['"]?(\w+)['"]?/gm)].map((m) => m[1]!)
  })
  if (bumps.some((b) => b === 'minor' || b === 'major')) return []
  return [`the public API changed since the last release (${changed.join(', ')}), but ${bumps.length ? 'the pending changesets give clarusjs only a patch' : 'no pending changeset releases clarusjs'}: a new or changed export is at least a minor (RELEASE.md, Versioning)`]
}

test('an API change since the last release comes with a minor changeset', () => {
  const api = resolve(import.meta.dirname, 'api')
  const released = resolve(api, 'released')
  const now = readdirSync(api).filter((f) => f.endsWith('.d.ts.txt'))
  const before = readdirSync(released).filter((f) => f.endsWith('.d.ts.txt'))
  const changed = [...new Set([...now, ...before])].sort().filter((f) => !now.includes(f) || !before.includes(f) || readFileSync(resolve(api, f), 'utf8') !== readFileSync(resolve(released, f), 'utf8'))
  const files = readdirSync(resolve(root, '.changeset')).filter((f) => f.endsWith('.md') && f !== 'README.md')
    .map((f): [string, string] => [f, readFileSync(resolve(root, '.changeset', f), 'utf8')])
  expect(apiBumpProblems(changed, files)).toEqual([])
  const patch: [string, string][] = [['p.md', "---\n'clarusjs': patch\n---\n\nFixed.\n"]]
  expect(apiBumpProblems(['views.d.ts.txt'], patch)).toEqual(['the public API changed since the last release (views.d.ts.txt), but the pending changesets give clarusjs only a patch: a new or changed export is at least a minor (RELEASE.md, Versioning)'])
  expect(apiBumpProblems(['views.d.ts.txt'], [])).toEqual(['the public API changed since the last release (views.d.ts.txt), but no pending changeset releases clarusjs: a new or changed export is at least a minor (RELEASE.md, Versioning)'])
  expect(apiBumpProblems(['views.d.ts.txt'], [...patch, ['m.md', '---\n"clarusjs": minor\n---\n\nAdded.\n']])).toEqual([])
  expect(apiBumpProblems([], patch)).toEqual([])
})

// #2190: an API change that breaks code written against the last release (test/api/compat.ts) comes with a pending
// **Breaking** changeset for clarusjs, unless test/api/compat-exempt.json names it, with why it isn't one (a type
// only returned to user code gaining a field). `changeset:version` empties the exemptions with each release.
export function compatGate(problems: string[], exempt: Record<string, string>, files: [string, string][]): string[] {
  const left = problems.filter((p) => !Object.hasOwn(exempt, p.slice(0, p.indexOf(': '))))
  if (!left.length) return []
  const breaking = files.some(([, text]) => /^\s*['"]?clarusjs['"]?\s*:/m.test(text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '') && /\*\*Breaking\b/.test(text))
  return breaking ? [] : left.map((p) => `${p}: since the last release, with no **Breaking** changeset for clarusjs (or an entry in test/api/compat-exempt.json saying why it isn't one)`)
}

test('a break since the last release has a Breaking changeset', () => {
  const api = resolve(import.meta.dirname, 'api')
  const exempt = JSON.parse(readFileSync(resolve(api, 'compat-exempt.json'), 'utf8')) as Record<string, string>
  const files = readdirSync(resolve(root, '.changeset')).filter((f) => f.endsWith('.md') && f !== 'README.md')
    .map((f): [string, string] => [f, readFileSync(resolve(root, '.changeset', f), 'utf8')])
  expect(compatGate(compatProblems(resolve(api, 'released'), api), exempt, files)).toEqual([])
  const patch: [string, string][] = [['p.md', "---\n'clarusjs': patch\n---\n\nFixed.\n"]]
  const gone = ['server:cache: removed']
  expect(compatGate(gone, {}, patch)).toEqual(['server:cache: removed: since the last release, with no **Breaking** changeset for clarusjs (or an entry in test/api/compat-exempt.json saying why it isn\'t one)'])
  expect(compatGate(gone, { 'server:cache': 'why' }, patch)).toEqual([])
  expect(compatGate(gone, {}, [['b.md', "---\n'clarusjs': minor\n---\n\n**Breaking:** cache() is gone.\n"]])).toEqual([])
}, 60_000)
