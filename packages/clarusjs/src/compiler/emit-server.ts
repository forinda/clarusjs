// IR → server module: `render(props) → string`. Runs at build time or per request.
import type { ComponentIR } from './ir.ts'
import { asWritten, htmlExpr, walk } from './html-expr.ts'
import { valueClause } from './parse.ts'
import { rewriteServer, useIdNames } from './script.ts'
import { contextLines, contextName, indentScript, inputsLine, propKey, propLocal, renderName } from './shared.ts'

export function emitServer(ir: ComponentIR, clientUrl: string, renderImports = false, loader?: string): string {
  const all = walk(ir.nodes)
  const html = htmlExpr(ir.nodes, asWritten, { island: ir.stateful ? ir.name : null, top: true })
  const script = ir.script ? rewriteServer(ir.script, renderImports) : ''
  const runtime = [
    script.includes('__cl_at(') && 'at as __cl_at',
    'escape as __cl_escape',
    all.some((n) => n.kind === 'hole' && n.json) && 'json as __cl_json',
    ir.stateful && 'island as __cl_island',
    all.some((n) => n.kind === 'attr' && n.name !== '...' && !n.prop?.only) && 'attr as __cl_attrHtml',
    html.includes('__cl_spreadHtml(') && 'spreadHtml as __cl_spreadHtml',
    html.includes('__cl_passedHtml(') && 'passedHtml as __cl_passedHtml',
    all.some((n) => n.kind === 'attr' && JSON.stringify(n.value).includes('__cl_classValue(')) && 'classValue as __cl_classValue',
    all.some((n) => n.kind === 'attr' && n.name !== '...' && !!n.base) && 'baseUrl as __cl_baseUrl',
    all.some((n) => n.kind === 'attr' && n.name === '...' && !!n.base) && 'baseAttrs as __cl_baseAttrs',
    all.some((n) => n.kind === 'attr' && JSON.stringify(n.value).includes('__cl_styleValue(')) && 'styleValue as __cl_styleValue',
    all.some((n) => n.kind === 'attr' && JSON.stringify(n.value).includes('__cl_styleWithout(')) && 'styleWithout as __cl_styleWithout',
    all.some((n) => (n.kind === 'if' || n.kind === 'await') && n.block >= 0) && 'blockHtml as __cl_blockHtml',
    all.some((n) => n.kind === 'await' && n.block < 0) && 'awaitHtml as __cl_awaitHtml',
    all.some((n) => n.kind === 'for' && n.block >= 0) && 'forHtml as __cl_forHtml',
    all.some((n) => n.kind === 'component' && n.region >= 0) && 'regionHtml as __cl_regionHtml',
    all.some((n) => n.kind === 'slot') && 'slot as __cl_slot',
    html.includes('__cl_persistIds(') && 'persistIds as __cl_persistIds',
    html.includes('__cl_regionIds(') && 'regionIds as __cl_regionIds',
    loader && 'loaded as __cl_loaded',
    html.includes('__cl_join(') && 'join as __cl_join',
    script.includes('__cl_snapshot(') && 'snapshot as __cl_snapshot',
    html.includes('__cl_sync(') && 'sync as __cl_sync',
    html.includes('__cl_attrs') && 'passed as __cl_passed',
    html.includes('d: __cl_d') && 'depth as __cl_depth',
  ].filter(Boolean).join(', ')
  let out = `import { ${runtime} } from 'clarusjs/runtime/server'\n`
  for (const imp of ir.imports) out += `import { render as ${renderName(imp.name)} } from '${imp.from}${renderImports ? '?render' : ''}'\n`
  for (const d of ir.dataImports) { const clause = valueClause(d.clause); if (clause) out += `import ${clause} from '${d.from}'\n` }
  for (const line of ir.scriptImports) out += `${line}\n`
  // effect() used without an import: the runtime's, as on the client (it runs once while the script runs)
  if (ir.effect) out += `import { effect } from 'clarusjs/runtime'\n`
  for (const line of ir.server?.imports ?? []) out += `${line}\n`

  // An island carries the class its parent passed to the browser, which re-renders its blocks with it.
  // An island's contexts go with its props (the value at render: it reads them from there in the browser).
  // Only a value both sides made public may go into the page: the reader's key, and the key it was provided with
  // (provide() records that in a Set under a symbol; a string key never is). Exactly true: a stray "false" isn't consent.
  const notPublic = (c: { name: string; key?: string }) => `(() => { throw new Error("[clarusjs] <${ir.name}> is an island and reads context \\"" + ${contextName(c)} + "\\", which isn't public: its value would be written into the page. The key it's read with and the key it's provided with must both be contextKey(name, { public: true })") })()`
  const sendable = (c: { name: string; key?: string }) => `${c.key}.public === true && (!__cl_cx || !{}.hasOwnProperty.call(__cl_cx, ${contextName(c)}) || __cl_cx[Symbol.for("clarusjs.publicContext")]?.has(${contextName(c)}) === true)`
  const cx = ir.contexts.length ? [`__cl_cx: { ${ir.contexts.map((c) => (c.key ? `[${contextName(c)}]: ${sendable(c)} ? ${c.name} : ${notPublic(c)}` : `[${contextName(c)}]: ${c.name}`)).join(', ')} }`] : []
  const props = `{ ${[...ir.inputs.map((i) => (propLocal(ir, i.name) === i.name ? i.name : `${propKey(i.name)}: ${propLocal(ir, i.name)}`)), ...cx, '...(__cl_opts?.class && { __cl_class: __cl_opts.class })'].join(', ')} }`

  // A <script server> that awaits makes render async (#430): its parents join what it returns.
  out += `\nexport ${ir.server?.awaits ? 'async ' : ''}function render(__cl_props = {}, __cl_slots, __cl_opts) {\n`
  out += unknownSlotCheck(ir)
  if (!ir.stateful) {
    // A script that only declares (no state, no browser work) still leaves the component stateless: say so, not "no script".
    // Short: a component an island re-renders ships this in its render module (the fixture site's budget: a longer
    // "its script only declares" cost 6 to 42 B gzip).
    const why = ir.script !== undefined ? ' only declares' : ' has no <script>'
    out += `  if (__cl_opts?.attach) throw new Error(${JSON.stringify(`[clarusjs] <${ir.name}>${why}, so attach="`)} + __cl_opts.attach + '" does nothing');\n`
  }
  // A component loader (#97): the data it loaded for this render fills the inputs; the parent's props win.
  if (loader) out += `  __cl_props = { ...__cl_loaded(${JSON.stringify(loader)}), ...__cl_props };\n`
  out += inputsLine(ir)
  if (ir.props) out += `  const ${ir.props.name} = { ${ir.props.keys.map((k) => (propLocal(ir, k) === k ? k : `${propKey(k)}: ${propLocal(ir, k)}`)).join(', ')} };\n` // defProps<T>(): read as props.name
  out += `  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";\n`
  // What the parent passed as attributes (#463), for the root element.
  // An island's data-cl-persist goes on its <cl-island> instead (#783): a swap keeps the island whole, wiring and all.
  const notPassed = [...ir.inputs.map((i) => i.name), ...(ir.stateful ? ['data-cl-persist'] : [])]
  // The data-cl- attributes authors write (TAG_MARKS in ir.ts), written on this component's tag, come in the options (__cl_opts.marks), never from props.
  if (html.includes('__cl_attrs')) out += `  const __cl_attrs = { ...__cl_passed(__cl_props, ${JSON.stringify(notPassed)}${ir.extends ? `, ${JSON.stringify(ir.extends)}` : ''}), ...__cl_opts?.marks };\n`
  out += contextLines(ir, '__cl_opts?.cx')
  // How deep in components this render is: nested data (or a cycle) stops at a limit with this component's name.
  if (html.includes('d: __cl_d')) out += `  const __cl_d = __cl_depth(__cl_opts, ${JSON.stringify(ir.name)});\n`
  // #833: no parent island on the server: emit() does nothing.
  if (ir.sends) out += `  const emit = () => true;\n`
  if (ir.script) out += indentScript(script)
  if (ir.server) out += indentScript(ir.server.body)
  out += ir.stateful
    ? `  return __cl_island(${JSON.stringify(ir.name)}, ${JSON.stringify(clientUrl)}, ${props}, ${html}, ${stateArg(ir)}, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);\n`
    : `  return ${html};\n`
  return out + '}\n'
}

/** Content for a slot this component doesn't have is an error (at render, so a build fails naming it). */
function unknownSlotCheck(ir: ComponentIR): string {
  const known = [...new Set(walk(ir.nodes).flatMap((n) => (n.kind === 'slot' ? [n.name] : [])))]
  const who = shownName(ir)
  const noDefault = JSON.stringify(`[clarusjs] ${who} has no <slot /> for the content passed to it`)
  const noNamed = JSON.stringify(`[clarusjs] ${who} has no slot "`)
  return `  for (const __cl_k in __cl_slots) if (!${JSON.stringify(known)}.includes(__cl_k)) throw new Error(__cl_k === "default" ? ${noDefault} : ${noNamed} + __cl_k + '"');\n`
}

/**
 * A component by its tag (<card>); a folder layout (+layout, #847) by its file from src/pages, since every folder's
 * is named +layout. Never the whole path: the message is in the server module.
 */
function shownName(ir: ComponentIR): string {
  const file = ir.file.replace(/\\/g, '/')
  if (!ir.name.startsWith('+') && !file.split('/').pop()!.startsWith('+')) return `<${ir.name}>`
  return /(?:^|\/)(src\/pages\/.*)$/.exec(file)?.[1] ?? file.split('/').slice(-2).join('/')
}

/** The component's state() values after its script ran: the island's starting point in the browser. */
function stateArg(ir: ComponentIR): string {
  const names = [...ir.signals].filter(([, kind]) => kind === 'state').map(([name]) => name)
  if (ir.script) names.push(...useIdNames(ir.scriptImports, ir.script)) // #1526: attach reuses the server's ids
  return names.length ? `{ ${names.join(', ')} }` : 'undefined'
}
