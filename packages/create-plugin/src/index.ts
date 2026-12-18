#!/usr/bin/env node
// pnpm create @clarusjs/plugin <name> [--kind hooks|adapter|both]: a plugin package in a new folder.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { generate, type Kind } from './generate.ts'

const KINDS: Kind[] = ['hooks', 'adapter', 'both']

// The clarusjs this generator was released with (pnpm writes the version over workspace:^ when it publishes).
function clarusjsVersion(): string {
  const range = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { devDependencies: Record<string, string> }).devDependencies.clarusjs!
  if (!range.startsWith('workspace:')) return range.replace(/^\D+/, '')
  return (JSON.parse(readFileSync(new URL('../../clarusjs/package.json', import.meta.url), 'utf8')) as { version: string }).version
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const flag = args.indexOf('--kind')
  let kind = flag >= 0 ? args.splice(flag, 2)[1] : undefined
  let arg = args[0]
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    arg ||= (await rl.question('Plugin name (clarusjs-<name> or @scope/<name>): ')).trim()
    while (!KINDS.includes(kind as Kind)) kind = (await rl.question('What does it do? hooks (build steps), adapter (a host) or both: ')).trim()
  } finally { rl.close() }
  // Unscoped names get the clarusjs- prefix the plugin rules ask for; the folder is the name's last part.
  const name = arg.startsWith('@') || arg.startsWith('clarusjs-') ? arg : `clarusjs-${arg}`
  const dir = resolve(name.split('/').pop()!)
  await generate(dir, { name, kind: kind as Kind, clarusjsVersion: clarusjsVersion() })
  console.log(`\n${name} is in ${dir}\n\n  cd ${name.split('/').pop()}\n  npm install\n  npm test\n\nThe plugin rules: https://clarusjs.com/reference/plugins`)
}

main().catch((e: Error) => { console.error(e.message); process.exitCode = 1 })
