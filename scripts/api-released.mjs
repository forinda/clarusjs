// After `changeset version` (the Version Packages PR): the public API as it is released, kept in
// packages/clarusjs/test/api/released/ with the version. `pnpm test` compares the pins against it: an API change since
// the last release needs a minor changeset (#2192), and the released declarations are what a new release must stay
// compatible with (#2190). A copy in the repo, since CI's checkout has no tags or history to read them from.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const api = resolve(import.meta.dirname, '../packages/clarusjs/test/api')
const released = resolve(api, 'released')
rmSync(released, { recursive: true, force: true })
mkdirSync(released)
for (const file of readdirSync(api).filter((f) => f.endsWith('.d.ts.txt'))) cpSync(resolve(api, file), resolve(released, file))
const { version } = JSON.parse(readFileSync(resolve(api, '../../package.json'), 'utf8'))
writeFileSync(resolve(released, 'VERSION'), `${version}\n`)
// The exemptions were for changes since the previous release: released now, so none carry over (#2190)
writeFileSync(resolve(api, 'compat-exempt.json'), '{}\n')
console.log(`api-released: clarusjs ${version}'s public API kept in test/api/released/`)
