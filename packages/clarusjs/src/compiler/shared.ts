// Small helpers shared by both emitters.
import type { ComponentIR } from './ir.ts'
import { scriptNames, templateRanges, type Signals } from './script.ts'
import { walk } from './html-expr.ts'
import { bindable } from './parse.ts'

/**
 * `const { start = 0, name } = props`, or '' when the component has no inputs. `let` when one is a model: the script
 * assigns it (#901: a function doing so wouldn't bundle, and would throw on the server).
 */
export function inputsLine(ir: ComponentIR, written?: Set<string>): string {
  if (!ir.inputs.length) return ''
  const parts = ir.inputs.map((i) => {
    const local = propLocal(ir, i.name)
    const bound = local === i.name ? local : `${propKey(i.name)}: ${local}`
    return i.default !== undefined ? `${bound} = ${i.default}` : bound
  })
  // defModel(() => d, { get }) (#833·8): the model reads through get, here too; the island is sent the value as it
  // came (__cl_raw_), which the browser reads through get in its turn. One the script writes (`written`) gets
  // __cl_m_x, whose v the script's writes go through (modelWrites in script.ts): set, then get, as the browser's
  // model does, so the server shows what the browser will (#1788 review).
  // ponytail: the box copies the browser's model for writes to the name only. A field written in place (cart.n = 1),
  // a destructuring default reading the model ([count, m = count] = xs) and when a throwing get runs can differ on the
  // server's first render (the browser's attach is right). Upgrade: keep the model stored, as the browser does, and
  // run the server script's reads and writes of it through the browser's rewrite (#1789).
  const got = ir.inputs.filter((i) => i.options).map((i) => {
    const local = propLocal(ir, i.name)
    const box = written?.has(i.name) ? `  const __cl_m_${local} = { get v() { return ${local} }, set v(__cl_x) { if (__cl_o_${local}.set) __cl_x = __cl_o_${local}.set(__cl_x); ${local} = __cl_o_${local}.get ? __cl_o_${local}.get(__cl_x) : __cl_x } };\n` : ''
    return `  const __cl_raw_${local} = ${local};\n  const __cl_o_${local} = ${i.options};\n  if (__cl_o_${local}.get) ${local} = __cl_o_${local}.get(${local});\n${box}`
  })
  return `  ${ir.inputs.some((i) => i.model) ? 'let' : 'const'} { ${parts.join(', ')} } = __cl_props;\n${got.join('')}`
}

/**
 * #830: with const props = defProps<T>() the script reads props.name, so it may declare a prop's name itself
 * (const { tone, ...rest } = props), and a prop may be named class (#1457). The compiler then binds that prop to a
 * __cl_ local ('data-x' too, #1474, and a prop named like a __cl_ local); the others keep their names.
 */
export function propLocal(ir: Pick<ComponentIR, 'props' | 'script' | 'server'>, name: string): string {
  if (!ir.props?.keys.includes(name) || (bindable(name) && !name.startsWith('__cl_') && !declared(ir).has(name))) return name
  return propKey(name) === name ? `__cl_p_${name}` : `__cl_p${ir.props.keys.indexOf(name)}` // 'data-x': by its place
}

/** The names the script (and a <script server>) declares at the top level of render() / attach(). */
function declared(ir: Pick<ComponentIR, 'script' | 'server'>): Set<string> {
  const names = (code: string | undefined) => { try { return code ? [...scriptNames(code)] : [] } catch { return [] } } // a script that doesn't parse fails with its own located error
  return new Set([...names(ir.script), ...names(ir.server?.body)])
}

/** A prop's name as an object key: quoted unless it is an identifier. */
export const propKey = (name: string) => (/^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name))

/** Dedent a script block and indent it by two spaces, one statement line per line. */
export function indentScript(code: string): string {
  const body = code.replace(/^\s*\n/, '').replace(/\s+$/, '')
  const ranges = templateRanges(body)
  let offset = 0
  const lines = body.split('\n').map((text) => {
    const start = offset
    offset += text.length + 1
    // A line that starts inside a template literal is string content: never re-indent it.
    return { text, literal: ranges.some(([a, b]) => start > a && start < b) }
  })
  const code_ = lines.filter((l) => !l.literal && l.text.trim())
  const indent = Math.min(...code_.map((l) => l.text.match(/^\s*/)![0].length))
  return lines.map((l) => (l.literal ? l.text : '  ' + l.text.slice(indent))).join('\n') + '\n'
}

// Generated names carry a __cl_ prefix so they can't collide with names in the author's <script>.
// `-` maps to `$`, which import names cannot contain after the first character, so the mapping is one-to-one.
export const renderName = (name: string) => '__cl_render_' + name.replace(/-/g, '$')

/**
 * The context a component renders its children with (#465): what it was given (render option cx), plus what its
 * script provides. provide(key, get) adds a getter, so a child reads the value current when it renders. Only when
 * the component calls components, places slots, reads context or provides.
 */
/** A context's name in the code: a string, or a typed key's name read at runtime. */
export const contextName = (c: { name: string; key?: string }) => (c.key ? `${c.key}.name` : JSON.stringify(c.name))

export function contextLines(ir: ComponentIR, incoming: string): string {
  const all = walk(ir.nodes)
  if (!ir.provides && !ir.contexts.length && !all.some((n) => n.kind === 'component' || n.kind === 'slot')) return ''
  let out = ir.provides
    // Which names were provided with a public key: a Set under a symbol, so no context name can reach or forge it; a
    // copy per provider, so a child's provide() doesn't change what its parent recorded.
    ? `  const __cl_cx = { ...${incoming}, [Symbol.for("clarusjs.publicContext")]: new Set(${incoming}?.[Symbol.for("clarusjs.publicContext")]) };\n  const provide = (k, get) => { const n = typeof k === 'string' ? k : k.name; if (typeof n !== 'string') throw new Error("[clarusjs] provide: a context's name is a string"); Object.defineProperty(__cl_cx, n, { get, enumerable: true, configurable: true }); __cl_cx[Symbol.for("clarusjs.publicContext")][typeof k !== 'string' && k.public === true ? 'add' : 'delete'](n) };\n`
    : `  const __cl_cx = ${incoming};\n`
  for (const c of ir.contexts) {
    const k = contextName(c) // a typed key (defContext(tabsKey)) is looked up by its name
    const missing = `throw new Error(${c.key ? `"[clarusjs] <${ir.name}> reads context \\"" + ${k} + "\\", which no component around it provides"` : JSON.stringify(`[clarusjs] <${ir.name}> reads context "${c.name}", which no component around it provides`)})`
    out += `  const ${c.name} = __cl_cx && {}.hasOwnProperty.call(__cl_cx, ${k}) ? ${c.key ? `__cl_cx[${k}]` : `__cl_cx.${c.name}`} : ${c.default !== undefined ? `(${c.default})` : `(() => { ${missing} })()`};\n`
  }
  return out
}
