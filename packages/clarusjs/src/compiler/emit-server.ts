// IR → server module: `render(props) → string`. Runs at build time or per request.
import type { ComponentIR, IRNode } from './ir.ts'
import { asWritten, htmlExpr, slotsObject, walk } from './html-expr.ts'
import { valueClause } from './parse.ts'
import { rewriteServer, serverModels, useIdNames } from './script.ts'
import { contextLines, contextName, indentScript, inputsLine, propKey, propLocal, renderName } from './shared.ts'

export function emitServer(ir: ComponentIR, clientUrl: string, renderImports = false, loader?: string, classMerge = false, fillUrl?: (index: number) => string | undefined, track: { script: string; emitted: string } = { script: '', emitted: '' }): string {
  // A folder layout's fills for the layouts around it (#850 P2): its `fills` export, by each layout's specifier.
  const given = ir.nodes.filter((n): n is Extract<typeof n, { kind: 'component' }> => n.kind === 'component' && n.name.startsWith('__cl_fills_'))
  if (given.length) ir = { ...ir, nodes: ir.nodes.filter((n) => !given.includes(n as never)), imports: ir.imports.filter((i) => !i.name.startsWith('__cl_fills_')) }
  const all = walk([...ir.nodes, ...given])
  // A template name that a located @for's helpers would be shadowed by (#842 P7 review: @for (__cl_row of …), free
  // outside an island): its loops render as before, without the location.
  const plainFor = renderImports || all.some((n) => [
    ...(n.kind === 'for' ? [n.item, ...n.aliases.map((a) => a.name)] : []),
    ...(n.kind === 'let' ? [n.name] : []),
    ...(n.kind === 'await' ? [n.then?.name, n.catch?.name] : []),
  ].some((x) => x?.includes('__cl_row')))
  const fills = given.length ? `{ ${given.map((n) => `${n.props.find((p) => p.name === 'for')!.expr}: ${slotsObject(n, asWritten, { island: null, browser: plainFor })}`).join(', ')} }` : ''
  const html = htmlExpr(ir.nodes, asWritten, { island: ir.stateful ? ir.name : null, top: true, browser: plainFor, ...(classMerge ? { merge: true } : {}), ...(fillUrl ? { fillUrl } : {}) })
  const used = html + fills
  // A model with options is a signal, read and written as the browser does (#1789)
  const kept = ir.inputs.filter((i) => i.options).map((i) => propLocal(ir, i.name))
  const script = ir.script ? rewriteServer(serverModels(ir.script, new Set(ir.inputs.filter((i) => i.options).map((i) => i.name)), (n) => propLocal(ir, n)), renderImports) : ''
  const runtime = [
    script.includes('__cl_at(') && 'at as __cl_at',
    kept.length && 'model as __cl_model',
    script.includes('__cl_write(') && 'write as __cl_write',
    'escape as __cl_escape',
    all.some((n) => n.kind === 'hole' && n.json) && 'json as __cl_json',
    ir.stateful && 'island as __cl_island',
    all.some((n) => n.kind === 'attr' && n.name !== '...' && !n.prop?.only) && 'attr as __cl_attrHtml',
    used.includes('__cl_spreadHtml(') && 'spreadHtml as __cl_spreadHtml',
    used.includes('__cl_passedHtml(') && 'passedHtml as __cl_passedHtml',
    used.includes('__cl_mergeClass(') && 'mergeClass as __cl_mergeClass',
    used.includes('__cl_fillAt(') && 'fillAt as __cl_fillAt',
    !!ir.rowSlots && 'rowFills as __cl_rowFills',
    all.some((n) => (n.kind === 'attr' && JSON.stringify(n.value).includes('__cl_classValue(')) || (n.kind === 'component' && !!n.classExpr)) && 'classValue as __cl_classValue',
    all.some((n) => n.kind === 'attr' && n.name !== '...' && !!n.base) && 'baseUrl as __cl_baseUrl',
    all.some((n) => n.kind === 'attr' && n.name === '...' && !!n.base) && 'baseAttrs as __cl_baseAttrs',
    all.some((n) => (n.kind === 'attr' && JSON.stringify(n.value).includes('__cl_styleValue(')) || (n.kind === 'component' && JSON.stringify(n.props).includes('__cl_styleValue('))) && 'styleValue as __cl_styleValue',
    all.some((n) => n.kind === 'attr' && JSON.stringify(n.value).includes('__cl_styleWithout(')) && 'styleWithout as __cl_styleWithout',
    all.some((n) => (n.kind === 'if' || n.kind === 'await') && n.block >= 0) && 'blockHtml as __cl_blockHtml',
    all.some((n) => n.kind === 'await' && n.block < 0) && 'awaitHtml as __cl_awaitHtml',
    all.some((n) => n.kind === 'for' && n.block >= 0) && 'forHtml as __cl_forHtml',
    used.includes('__cl_rows(') && 'forRows as __cl_rows',
    used.includes('__cl_row(') && 'forRow as __cl_row',
    all.some((n) => n.kind === 'component' && n.region >= 0) && 'regionHtml as __cl_regionHtml',
    all.some((n) => n.kind === 'slot') && 'slot as __cl_slot',
    used.includes('__cl_persistIds(') && 'persistIds as __cl_persistIds',
    used.includes('__cl_regionIds(') && 'regionIds as __cl_regionIds',
    loader && 'loaded as __cl_loaded',
    used.includes('__cl_join(') && 'join as __cl_join',
    used.includes('__cl_same(') && 'same as __cl_same',
    script.includes('__cl_snapshot(') && 'snapshot as __cl_snapshot',
    used.includes('__cl_sync(') && 'sync as __cl_sync',
    (used.includes('__cl_attrs') || !!ir.attrs) && 'passed as __cl_passed',
    ir.passedBound && 'shipAttrs as __cl_shipAttrs',
    used.includes('d: __cl_d') && 'depth as __cl_depth',
  ].filter(Boolean).join(', ')
  let out = `import { ${runtime} } from 'clarusjs/runtime/server'\n`
  for (const imp of ir.imports) out += `import { render as ${renderName(imp.name)}${used.includes(`__cl_fills_${imp.name}(`) ? `, fills as __cl_fills_${imp.name}` : ''} } from '${imp.from}${renderImports ? '?render' : ''}'\n`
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
  const props = `{ ${[...ir.inputs.map((i) => (i.options ? `${propKey(i.name)}: __cl_raw_${propLocal(ir, i.name)}` : propLocal(ir, i.name) === i.name ? i.name : `${propKey(i.name)}: ${propLocal(ir, i.name)}`)), ...cx, '...(__cl_opts?.class && { __cl_class: __cl_opts.class })', ...(ir.passedBound ? [`...__cl_shipAttrs(__cl_attrs, ${JSON.stringify(ir.passedBound)})`] : [])].join(', ')} }`

  // A <script server> that awaits makes render async (#430): its parents join what it returns.
  // Declared under an internal name and exported as render (#1861): the script's imports sit beside it, and one may be
  // called render.
  const head = `\n${ir.server?.awaits ? 'async ' : ''}function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {\n`
  let checks = unknownSlotCheck(ir)
  if (!ir.stateful) {
    // A script that only declares (no state, no browser work) still leaves the component stateless: say so, not "no script".
    // Short: a component an island re-renders ships this in its render module (the fixture site's budget: a longer
    // "its script only declares" cost 6 to 42 B gzip).
    const why = ir.script !== undefined ? ' only declares' : ' has no <script>'
    checks += `  if (__cl_opts?.attach) throw new Error(${JSON.stringify(`[clarusjs] <${ir.name}>${why}, so attach="`)} + __cl_opts.attach + '" does nothing');\n`
  }
  // What render and fills both run first: the inputs, the script.
  let pre = ''
  // A component loader (#97): the data it loaded for this render fills the inputs; the parent's props win.
  // defAttrs() reads what the parent wrote, from before the loader's data (that never becomes an attribute).
  if (loader && ir.passAll) pre += '  const __cl_given = __cl_props;\n'
  if (loader) pre += `  __cl_props = { ...__cl_loaded(${JSON.stringify(loader)}), ...__cl_props };\n`
  pre += inputsLine(ir)
  if (ir.props) pre += `  const ${ir.props.name} = { ${ir.props.keys.map((k) => (propLocal(ir, k) === k ? k : `${propKey(k)}: ${propLocal(ir, k)}`)).join(', ')} };\n` // defProps<T>(): read as props.name
  pre += `  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";\n`
  // What the parent passed as attributes (#463), for the root element.
  // An island's data-cl-persist goes on its <cl-island> instead (#783): a swap keeps the island whole, wiring and all.
  const notPassed = [...ir.inputs.map((i) => i.name), ...(ir.stateful ? ['data-cl-persist'] : [])]
  // The data-cl- attributes authors write (TAG_MARKS in ir.ts), written on this component's tag, come in the options (__cl_opts.marks), never from props.
  // defAttrs() takes every name only from a parent's tag (every compiled call passes cx): a view's props pass by the usual
  // names, as a root's do. A page and its layouts (l: the handler's page render, a page's layout call) take none: route
  // params and load() data are never attributes (#1893).
  if (used.includes('__cl_attrs') || ir.attrs) pre += `  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(${loader && ir.passAll ? '__cl_given' : '__cl_props'}, ${JSON.stringify(notPassed)}${ir.passAll ? `, !!__cl_opts && 'cx' in __cl_opts && !__cl_opts.l || ${JSON.stringify(ir.extends ?? [])}` : ir.extends ? `, ${JSON.stringify(ir.extends)}` : ''}), ...__cl_opts?.marks };\n`
  if (ir.attrs) pre += `  const ${ir.attrs} = __cl_attrs;\n` // defAttrs() (#825 P5)
  pre += contextLines(ir, '__cl_opts?.cx')
  // $slots: which of its slots were given content, fixed for this render. An island sends it with its state.
  if (ir.slots) pre += `  const $slots = { ${ir.slots.map((n) => `${JSON.stringify(n)}: !!__cl_slots?.[${JSON.stringify(n)}]`).join(', ')} };\n`
  // How deep in components this render is: nested data (or a cycle) stops at a limit with this component's name.
  if (used.includes('d: __cl_d')) pre += `  const __cl_d = __cl_depth(__cl_opts, ${JSON.stringify(ir.name)});\n`
  // #833: no parent island on the server: emit() does nothing.
  if (ir.sends) pre += `  const emit = () => true;\n`
  // the script's copy, for its source map (#884 P2)
  if (ir.script) { track.script = script; track.emitted = indentScript(script); pre += track.emitted }
  for (const l of kept) pre += `  ${l} = __cl_s_${l}.get();\n` // what the template reads: the model's value now
  if (ir.server) pre += indentScript(ir.server.body)
  out += head + checks + pre
  out += ir.stateful
    ? `  return __cl_island(${JSON.stringify(ir.name)}, ${JSON.stringify(clientUrl)}, ${props}, ${html}, ${stateArg(ir)}, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]${ir.rowSlots ? `, __cl_rowFills(__cl_slots, ${JSON.stringify(ir.rowSlots)}${renderImports ? ', 1' : ''})` : ''});\n`
    : `  return ${html};\n`
  out += '}\nexport { __cl_render as render }\n'
  // Set up where a fill renders, inside the layouts around it: once per context they provide there (#850 P2).
  if (fills) {
    // A fill that only forwards one of this layout's slots, with no fallback, is absent unless that slot was given, so
    // the parent's fallback still shows (#1741 review).
    const blank = (x: IRNode) => x.kind === 'static' && !x.html.trim()
    const forwards = (nodes: IRNode[]) => { const real = nodes.filter((x) => !blank(x)); return real.length === 1 && real[0]!.kind === 'slot' && real[0]!.fallback.every(blank) ? real[0]!.name : undefined }
    const lazy = given.map((n) => { const k = n.props.find((p) => p.name === 'for')!.expr; return `${k}: { ${n.fills.map((f) => { const fn = `(_, __cl_cx) => __cl_setUp(__cl_cx)[${k}][${JSON.stringify(f.name)}]?.(_, __cl_cx) ?? ""`; const fw = forwards(f.nodes); return `${JSON.stringify(f.name)}: ${fw === undefined ? fn : `__cl_slots?.[${JSON.stringify(fw)}] ? ${fn} : undefined`}` }).join(', ')} }` })
    out += `\nfunction __cl_fills(__cl_props = {}, __cl_slots, __cl_opts) {\n  const __cl_set = new Map();\n  const __cl_setUp = (__cl_cx) => __cl_set.get(__cl_cx) ?? __cl_set.set(__cl_cx, ((__cl_opts) => {\n${pre}  return ${fills};\n  })({ ...__cl_opts, cx: __cl_cx })).get(__cl_cx);\n  return { ${lazy.join(', ')} };\n}\nexport { __cl_fills as fills }\n`
  }
  return out
}

/** Content for a slot this component doesn't have is an error (at render, so a build fails naming it). */
function unknownSlotCheck(ir: ComponentIR): string {
  const known = [...new Set(walk(ir.nodes).flatMap((n) => (n.kind === 'slot' ? [n.name] : [])))]
  const who = shownName(ir)
  const noDefault = JSON.stringify(`[clarusjs] ${who} has no <slot /> for the content passed to it`)
  const noNamed = JSON.stringify(`[clarusjs] ${who} has no slot "`)
  return `  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && !${JSON.stringify(known)}.includes(__cl_k)) throw new Error(__cl_k === "default" ? ${noDefault} : ${noNamed} + __cl_k + '"');\n`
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
  if (ir.slots) names.push('$slots')
  return names.length ? `{ ${names.join(', ')} }` : 'undefined'
}
