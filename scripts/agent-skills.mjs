// Each agent in .claude/agents/ as a skill in .claude/skills/<name>/SKILL.md: the same brief, followed in the current
// session instead of a subagent (cheaper: no fresh context re-reading the repo). The agent file is the source; run
// `node scripts/agent-skills.mjs` after editing one, and `--check` (part of `pnpm test`) fails while a skill is stale.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const agents = join(root, '.claude/agents'), skills = join(root, '.claude/skills')
const check = process.argv.includes('--check')
const stale = []

const want = new Map()
for (const file of readdirSync(agents).filter((f) => f.endsWith('.md')).sort()) {
  // LF whatever the checkout's line endings (core.autocrlf), here and in the comparison below
  const text = readFileSync(join(agents, file), 'utf8').replace(/\r\n/g, '\n')
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text)
  if (!m) throw new Error(`${file}: no frontmatter`)
  // a description may be quoted in the brief; JSON-quoted in the skill, so ': ' in it stays valid YAML
  const field = (k) => new RegExp(`^${k}:\\s*(.*)$`, 'm').exec(m[1])?.[1]?.trim()
  const name = field('name') ?? file.replace(/\.md$/, '')
  // a quoted scalar is its value: "…" as JSON (YAML's double quotes are JSON's escapes), '…' with '' for '
  const raw = field('description')
  const description = raw?.startsWith('"') ? JSON.parse(raw) : raw?.startsWith("'") ? raw.slice(1, -1).replaceAll("''", "'") : raw
  if (!description) throw new Error(`${file}: no description`)
  want.set(name, `---
name: ${name}
description: ${JSON.stringify(description)}
disable-model-invocation: true
---

<!-- Generated from .claude/agents/${file} by scripts/agent-skills.mjs: edit the agent, then run the script. -->

The ${name} agent's brief, followed here in this session instead of a subagent. Where it says to report to "the lead", report to the user; where it limits what you may do (read-only, never push or post), those limits hold here too.

${m[2].trimStart()}`)
}

for (const [name, content] of want) {
  const file = join(skills, name, 'SKILL.md')
  if (existsSync(file) && readFileSync(file, 'utf8').replace(/\r\n/g, '\n') === content) continue
  if (check) stale.push(name)
  else { mkdirSync(join(skills, name), { recursive: true }); writeFileSync(file, content) }
}
// A skill generated for an agent that is gone
for (const dir of existsSync(skills) ? readdirSync(skills) : []) {
  const file = join(skills, dir, 'SKILL.md')
  if (want.has(dir) || !existsSync(file) || !readFileSync(file, 'utf8').includes('by scripts/agent-skills.mjs')) continue
  if (check) stale.push(dir)
  else rmSync(join(skills, dir), { recursive: true })
}
if (stale.length) {
  console.error(`.claude/skills out of date for: ${stale.join(', ')}. Run: node scripts/agent-skills.mjs`)
  process.exit(1)
}
