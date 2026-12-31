// The docs site's EJS engine (#2120): .ejs files under src/ are views render() renders through EJS. EJS is a
// devDependency of the site only; clarusjs depends on no engine. Includes are read through load(), so they work
// without a filesystem. Write them from src/ (<%- include('/emails/parts/footer.ejs') %>): EJS looks a relative one up
// on disk, where the build's templates aren't, so it can only be read from the template render() was given.
import ejs from 'ejs'
import type { EngineRender } from 'clarusjs/views'

// ponytail: EJS resolves with Node's path, which gives C:\src\… on Windows: the path from the root again
const fromRoot = (path: string) => path.replace(/\\/g, '/').replace(/^[a-z]:/i, '')

const render: EngineRender = (template, data, { file, load }) =>
  ejs.render(template, data, {
    filename: file,
    root: '/src',
    includer: (path, resolved) => ({ template: load(resolved ? fromRoot(resolved) : path) ?? `<!-- no template ${path} -->` }),
  })

export default render
