// scripts/agent-skills.mjs (#1711 review): a checkout in a folder with a space, briefs with CRLF line endings
// (core.autocrlf), and descriptions with ": " in them all give skills whose frontmatter is valid YAML.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const here = new URL('.', import.meta.url)
const { parse } = createRequire(new URL('../packages/content/package.json', import.meta.url))('yaml')

test('skills from CRLF briefs in a folder with a space: generated, fresh, valid YAML', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'agent skills ')), 'a checkout')
  mkdirSync(join(root, '.claude/agents'), { recursive: true })
  mkdirSync(join(root, 'scripts'))
  cpSync(new URL('agent-skills.mjs', here), join(root, 'scripts/agent-skills.mjs'))
  const agents = new URL('../.claude/agents/', import.meta.url)
  for (const f of readdirSync(agents)) writeFileSync(join(root, '.claude/agents', f), readFileSync(new URL(f, agents), 'utf8').replace(/\r?\n/g, '\r\n'))
  // a quoted description in the brief: the skill's is its value, without the quotes
  writeFileSync(join(root, '.claude/agents/quoted.md'), '---\r\nname: quoted\r\ndescription: "A long description: for a tooling agent."\r\n---\r\nBody\r\n')
  writeFileSync(join(root, '.claude/agents/single.md'), "---\nname: single\ndescription: 'It''s quoted: once, in single quotes'\n---\nBody\n")
  const run = (...args) => execFileSync(process.execPath, [join(root, 'scripts/agent-skills.mjs'), ...args], { encoding: 'utf8' })
  run()
  run('--check') // throws while stale
  for (const name of readdirSync(join(root, '.claude/skills'))) {
    const text = readFileSync(join(root, '.claude/skills', name, 'SKILL.md'), 'utf8')
    const front = parse(/^---\n([\s\S]*?)\n---\n/.exec(text)[1])
    assert.equal(front.name, name)
    assert.ok(front.description.length > 20, name)
  }
  const desc = (n) => parse(/^---\n([\s\S]*?)\n---\n/.exec(readFileSync(join(root, '.claude/skills', n, 'SKILL.md'), 'utf8'))[1]).description
  assert.equal(desc('quoted'), 'A long description: for a tooling agent.')
  assert.equal(desc('single'), "It's quoted: once, in single quotes")
})
