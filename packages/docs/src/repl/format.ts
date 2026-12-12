// The playground's Format (#1386): Prettier with the clarusjs plugin, as `prettier --plugin @clarusjs/prettier-plugin`
// formats a .tscl file. Runs in the compile worker (the plugin reads files with the compiler, which stays off the page's
// main thread); Prettier and its parsers load on the first use only.
import * as tscl from '@clarusjs/prettier-plugin'

export async function format(source: string): Promise<string> {
  const [prettier, html, angular, babel, estree, typescript, postcss] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/html'),
    import('prettier/plugins/angular'),
    import('prettier/plugins/babel'),
    import('prettier/plugins/estree'),
    import('prettier/plugins/typescript'),
    import('prettier/plugins/postcss'),
  ])
  return prettier.format(source, {
    parser: 'tscl',
    filepath: 'App.tscl',
    plugins: [tscl, html, angular, babel, estree, typescript, postcss],
  })
}
