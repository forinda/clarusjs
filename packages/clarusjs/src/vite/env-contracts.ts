// Env contracts (experimental, clarusjs/env): the app's (env: './src/env.ts') and each plugin's (ctx.env), loaded with
// Vite (TypeScript in packages works) and checked as one table at build and in dev; the server entry checks them again
// when the server starts (hosts set secrets at run time).
import { runnerImport } from 'vite'
import { contractOf, envTable, parseEnv, type EnvContract } from '../env.ts'

export type ContractModule = { owner: string; module: string }

/** Each module's contract, with its owner. */
export function loadContracts(list: ContractModule[], root: string): Promise<[string, EnvContract<any, any>][]> {
  return Promise.all(list.map(async ({ owner, module }) => {
    const { module: exports } = await runnerImport<{ default?: unknown; env?: unknown }>(module, { root, configFile: false, logLevel: 'silent' })
    return [owner, contractOf(owner, module, exports)] as [string, EnvContract<any, any>]
  }))
}

/** What's wrong with the environment against the contracts, as one message; undefined when nothing is. */
export function checkContracts(contracts: [string, EnvContract<any, any>][], server: Record<string, string | undefined>, browser: Record<string, string>): string | undefined {
  try {
    const table = envTable(contracts)
    const problems: string[] = []
    for (const [entries, source] of [[table.server, server], [table.browser, browser]] as const) {
      try { parseEnv(entries, table.owners, source) } catch (e) { problems.push((e as Error).message.replace(/^clarusjs: env: /, '')) }
    }
    return problems.length ? `clarusjs: env: ${problems.join('; ')}` : undefined
  } catch (e) {
    return (e as Error).message
  }
}
