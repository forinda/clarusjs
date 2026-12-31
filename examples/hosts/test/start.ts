// How the tests start a host's recipe: a Node host's start(root), or Bun's and Deno's script, which prints its address.
import { spawn, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import type { Running } from '../hosts/listen.ts'

export const root = resolve(import.meta.dirname, '../site')

// Bun and Deno run the recipe as a script (it prints its address); skipped where the runtime isn't installed
// (CI's hosts job sets REQUIRE_RUNTIMES to the ones it installs, bun, so a missing one fails there instead)
export const has = (bin: string) => spawnSync(bin, ['--version']).status === 0 || (process.env.REQUIRE_RUNTIMES ?? '').split(',').includes(bin)
export const script = (bin: string, args: string[]) => async (): Promise<Running> => {
  const child = spawn(bin, [...args, root], { cwd: resolve(import.meta.dirname, '..'), stdio: ['ignore', 'pipe', 'inherit'] })
  const url = await new Promise<string>((done, fail) => {
    child.stdout.on('data', (d: Buffer) => { const m = /http:\/\/\S+/.exec(String(d)); if (m) done(m[0]) })
    child.once('exit', (code) => fail(new Error(`${bin} exited with ${code}`)))
  })
  return { url, close: async () => { child.kill() } }
}
export const node = (name: string) => async () => (await import(`../hosts/${name}.ts`)).start(root) as Promise<Running>

