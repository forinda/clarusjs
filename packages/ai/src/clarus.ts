// The project's own clarusjs command line (check, explain), run as a child process: the same version and the same
// results as the project's scripts and CI.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/** The clarusjs package folder `root` uses: node_modules/clarusjs here or in a parent folder. */
function clarusDir(root: string): string | undefined {
  for (let dir = resolve(root); ; dir = dirname(dir)) {
    const candidate = resolve(dir, 'node_modules/clarusjs/package.json')
    if (existsSync(candidate)) return dirname(candidate)
    if (dir === dirname(dir)) return undefined
  }
}

/** Stop a process and the ones it started (check's tsc): its process group, or its tree on Windows. */
function stopTree(pid: number): void {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
  else try { process.kill(-pid, 'SIGKILL') } catch {} // ended meanwhile
}

/**
 * Run `clarusjs <args>` with the clarusjs installed for `root` (the server's folder: never a folder from a tool call).
 * `stopped`: the server stopped it (past `timeout`, or past `limit` bytes of output): what it printed is partial.
 */
export function runClarus(args: string[], root: string, timeout = 10 * 60_000, limit = 64 * 1024 * 1024): Promise<{ status: number; stdout: string; stderr: string; stopped: boolean }> {
  const dir = clarusDir(root)
  if (!dir) return Promise.resolve({ status: 1, stdout: '', stderr: `clarusjs isn't installed in ${root} (no node_modules/clarusjs): install it, or pass the project's folder as root.`, stopped: false })
  const bin = (JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')) as { bin?: { clarusjs?: string } }).bin?.clarusjs ?? 'dist/cli/index.js'
  // A workspace checkout runs the source (its dist/ may be stale or not built); the published package has no src/.
  const source = resolve(dir, 'src/cli/index.ts')
  const argv = existsSync(source) ? ['--experimental-strip-types', '--no-warnings', source] : [resolve(dir, bin)]
  return new Promise((done) => {
    // Its own process group (POSIX), so a run that never ends (waiting on another check of the project) is stopped
    // with what it started: check waits on tsc synchronously, and tsc would run on after its parent alone was killed.
    const child = spawn(process.execPath, [...argv, ...args], { cwd: root, detached: process.platform !== 'win32', windowsHide: true })
    let stdout = ''
    let stderr = ''
    // Why it was stopped, if it was: past the timeout, or printing more than the server keeps.
    let stopped: string | undefined
    const stop = (why: string) => { if (!stopped) { stopped = why; stopTree(child.pid!) } }
    let bytes = 0
    const take = (d: string): string => {
      if (stopped) return ''
      bytes += Buffer.byteLength(d)
      if (bytes <= limit) return d
      stop(`printed more than ${limit / 1024 / 1024 >= 1 ? `${limit / 1024 / 1024} MiB` : `${limit / 1024} KiB`}`)
      return ''
    }
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += take(d)))
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += take(d)))
    const timer = setTimeout(() => stop(`didn't finish in ${timeout / 1000} s`), timeout)
    child.on('error', (err) => { clearTimeout(timer); done({ status: 1, stdout, stderr: stderr || String(err), stopped: false }) })
    // close: once every process holding its output has ended, the stopped ones included
    child.on('close', (status) => {
      clearTimeout(timer)
      if (stopped) done({ status: 1, stdout, stderr: `clarusjs ${args[0]} ${stopped} and was stopped: run it in a terminal (npx clarusjs ${args[0]}) to see what it's doing.`, stopped: true })
      else done({ status: status ?? 1, stdout, stderr, stopped: false })
    })
  })
}
