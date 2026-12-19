// #1689: clarusjs migrate rewrites the deprecated adapter option in vite.config: the option goes, the adapter plugin
// is imported and added after clarusjs() in plugins. One it can't rewrite safely gets a note instead.
import { expect, test } from 'vitest'
import { migrateConfig } from '../../src/cli/migrate-config.ts'

test('#1689: adapter: \'netlify\' becomes the @clarusjs/deploy plugin after clarusjs()', () => {
  const source = `import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'

export default defineConfig({
  plugins: [clarusjs({ adapter: 'netlify', fragments: true })],
})
`
  expect(migrateConfig(source, 'vite.config.ts')).toEqual({
    code: `import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import netlify from '@clarusjs/deploy/netlify'

export default defineConfig({
  plugins: [clarusjs({ fragments: true }), netlify()],
})
`,
    notes: ['vite.config.ts: the netlify adapter is now a plugin from @clarusjs/deploy: install it (pnpm add -D @clarusjs/deploy)'],
  })
})

test('#1689: the option alone, last, or on its own line; other plugins stay where they are', () => {
  const one = migrateConfig(`import clarusjs from 'clarusjs/vite'\nexport default { plugins: [tailwind(), clarusjs({ adapter: "vercel" }), other()] }\n`, 'vite.config.mjs')
  expect(one.code).toBe(`import clarusjs from 'clarusjs/vite'\nimport vercel from '@clarusjs/deploy/vercel'\nexport default { plugins: [tailwind(), clarusjs(), vercel(), other()] }\n`)
  const lines = migrateConfig(`import clarusjs from 'clarusjs/vite'\nexport default {\n  plugins: [\n    clarusjs({\n      base: '/docs/',\n      adapter: 'cloudflare',\n    }),\n  ],\n}\n`, 'vite.config.ts')
  expect(lines.code).toBe(`import clarusjs from 'clarusjs/vite'\nimport cloudflare from '@clarusjs/deploy/cloudflare'\nexport default {\n  plugins: [\n    clarusjs({\n      base: '/docs/',\n    }),\n    cloudflare(),\n  ],\n}\n`)
})

test('#1689: a config it can\'t rewrite safely is left as it is, with a note', () => {
  const computed = `import clarusjs from 'clarusjs/vite'\nconst a = process.env.A\nexport default { plugins: [clarusjs({ adapter: a })] }\n`
  expect(migrateConfig(computed, 'vite.config.ts')).toEqual({ code: computed, notes: [expect.stringMatching(/^vite\.config\.ts: the adapter option isn't a literal .*by hand/)] })
  const elsewhere = `import clarusjs from 'clarusjs/vite'\nconst plugins = [clarusjs({ adapter: 'netlify' })]\nexport default { plugins }\n`
  expect(migrateConfig(elsewhere, 'vite.config.ts').notes).toEqual([expect.stringMatching(/^vite\.config\.ts: .*not in a plugins: \[…\] list.*by hand/)])
  expect(migrateConfig(elsewhere, 'vite.config.ts').code).toBe(elsewhere)
  const none = `import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs()] }\n`
  expect(migrateConfig(none, 'vite.config.ts')).toEqual({ code: none, notes: [] })
})

// #1689: migrate over files reads the project's vite.config too (the folder it runs in)
test('#1689: migrateFiles() lists and writes vite.config with the .tscl files', async () => {
  const { mkdtempSync, readFileSync, writeFileSync, mkdirSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { resolve } = await import('node:path')
  const { migrateFiles } = await import('../../src/cli/migrate-files.ts')
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-migrate-config-'))
  mkdirSync(resolve(root, 'src'))
  writeFileSync(resolve(root, 'vite.config.ts'), `import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ adapter: 'netlify' })] }\n`)
  expect(migrateFiles([resolve(root, 'src')], false, root).changed).toEqual(['vite.config.ts'])
  migrateFiles([resolve(root, 'src')], true, root)
  expect(readFileSync(resolve(root, 'vite.config.ts'), 'utf8')).toContain('plugins: [clarusjs(), netlify()]')
})

// #1713 review: what the rewrite must not break. Each output parses; a case it can't be sure of is left with a note.
test('#1713 review: comments, trailing commas and semicolons give valid configs', () => {
  const cases: [string, string][] = [
    [`import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ adapter: 'netlify' /* hosting */, fragments: true })] }\n`, `clarusjs({ fragments: true }), netlify()`],
    [`import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ adapter: 'netlify' },)] }\n`, `clarusjs(), netlify()`],
    [`import clarusjs from 'clarusjs/vite'; export default { plugins: [clarusjs({ adapter: 'netlify' })] }\n`, `import netlify from '@clarusjs/deploy/netlify';`],
  ]
  for (const [source, has] of cases) {
    const out = migrateConfig(source, 'vite.config.ts')
    expect(out.code).toContain(has)
    expect(() => new Function(out.code.replace(/^import .*$/gm, '').replace(/export default/, 'return'))).not.toThrow()
  }
})

test('#1713 review: a shadowed clarusjs, a taken adapter name, spreads and repeated keys are left with a note', () => {
  const left = [
    `import clarusjs from 'clarusjs/vite'\nfunction make(clarusjs) { return { plugins: [clarusjs({ adapter: 'netlify' })] } }\nexport default make(clarusjs)\n`,
    `import clarusjs from 'clarusjs/vite'\nfunction netlify() {}\nexport default { plugins: [clarusjs({ adapter: 'netlify' })] }\n`,
    `import clarusjs from 'clarusjs/vite'\nclass netlify {}\nexport default { plugins: [clarusjs({ adapter: 'netlify' })] }\n`,
    `import clarusjs from 'clarusjs/vite'\nconst { netlify } = await import('./x.js')\nexport default { plugins: [clarusjs({ adapter: 'netlify' })] }\n`,
    `import clarusjs from 'clarusjs/vite'\nexport default (netlify) => ({ plugins: [clarusjs({ adapter: 'netlify' })] })\n`,
    `import clarusjs from 'clarusjs/vite'\nconst shared = { adapter: 'netlify' }\nexport default { plugins: [clarusjs({ ...shared, adapter: 'netlify' })] }\n`,
    `import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ adapter: 'netlify', adapter: 'vercel' })] }\n`,
    `import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ ['adapter']: 'vercel', adapter: 'netlify' })] }\n`,
  ]
  for (const source of left) {
    const out = migrateConfig(source, 'vite.config.ts')
    expect(out.code, source).toBe(source)
    expect(out.notes, source).toEqual([expect.stringMatching(/^vite\.config\.ts: .*by hand/)])
  }
})
