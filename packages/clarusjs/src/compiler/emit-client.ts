// IR → client module: `attach(root, props)`. Runs in the browser, only for stateful components.
import { guardCode } from './events.ts'
import type { ComponentIR, IRNode } from './ir.ts'
import { FOR_IMPLICIT, valueClause } from './parse.ts'
import { attrValue, attrValueExpr, componentCall, htmlExpr, tagArg, walk, whichExpr, type Rewriter, rowNames, rowParams, rowDerived, AT } from './html-expr.ts'
import { formName, handlerAwaits, importedAs, rewriteClient, rewriteClientExpr, useIdNames, wrapExpr, type Signals } from './script.ts'
import { contextLines, indentScript, inputsLine, mark, propKey, propLocal, renderName, unmark } from './shared.ts'

// #864: a @for row or @if branch rendered in the browser sits where islands around it (a menu holding the list) may
// provide context: the runtime passes its place, and it renders with the context there.
const places = (nodes: IRNode[]) => walk(nodes).some((x) => x.kind === 'component' || x.kind === 'slot')
const atPlace = (nodes: IRNode[], params: string, body: string, cx = places(nodes)) => `(${cx && !params ? AT : params}) => ${body}`
const placed = (all: IRNode[]) => all.some((x) => (x.kind === 'for' || x.kind === 'if' || x.kind === 'await') && x.block >= 0 && places([x]))

/** `hot`: in dev, the module that swaps a changed island in place (#53); its updates are accepted. */
export function emitClient(ir: ComponentIR, hot?: string, track: { script: string; emitted: string } = { script: '', emitted: '' }): string {
  if (!ir.stateful) return 'export {}\n'
  const kinds = new Set(ir.signals.values())
  const signals = ir.signals // #830: defProps<T>() inputs under their __cl_ locals (ir.ts keys them so)
  const all = walk(ir.nodes)
  const hasHoles = all.some((n) => (n.kind === 'hole' && n.reactive) || (n.kind === 'slot' && n.row))
  const hasBlocks = all.some((n) => (n.kind === 'if' || n.kind === 'await') && n.block >= 0)
  const hasFors = all.some((n) => n.kind === 'for' && n.block >= 0)
  const hasRegions = all.some((n) => n.kind === 'component' && n.region >= 0)
  const rendersHtml = hasBlocks || hasFors || hasRegions
  const script = ir.script ? rewriteClient(ir.script, signals, { stateFromServer: true, forms: formName(ir.scriptImports), ids: useIdNames(ir.scriptImports, ir.script) }) : ''
  const own = new Set(ir.scriptImports.flatMap((line) => importedAs(line, 'clarusjs/runtime').map((x) => x.name)))
  const used = [
    (kinds.has('state') || kinds.has('input')) && 'state',
    // defAttrs()'s signal under the compiler's own name: the script may name something else state (#1886 review)
    ir.attrs && 'state as __cl_signal',
    kinds.has('derived') && 'derived',
    kinds.has('shared') && 'shared',
    ir.effect && 'effect',
    hasHoles && 'holes as __cl_holes',
    hasHoles && 'text as __cl_text',
    ir.events.length > 0 && 'on as __cl_on',
    ir.events.some((e) => /\$values\b/.test(e.handler)) && 'values as __cl_values',
    all.some((n) => n.kind === 'attr' && n.reactive && n.name !== '...' && !n.prop && !n.own) && 'attr as __cl_attr',
    all.some((n) => n.kind === 'attr' && n.reactive && !!n.own) && 'styleProps as __cl_styleProps',
    all.some((n) => n.kind === 'attr' && n.reactive && !!n.prop) && 'prop as __cl_prop',
    all.some((n) => n.kind === 'attr' && n.reactive && n.name === '...') && 'spread as __cl_spread',
    all.some((n) => (n.kind === 'if' || n.kind === 'await') && !n.transition && n.block >= 0) && 'block as __cl_block',
    all.some((n) => n.kind === 'await' && n.block >= 0) && 'awaited as __cl_awaited',
    all.some((n) => n.kind === 'for' && !n.transition && n.block >= 0) && 'forBlock as __cl_for',
    all.some((n) => (n.kind === 'for' && n.block >= 0 && rowNames(n, ir.events).some((x) => x !== '$count')) || n.kind === 'let') && 'derived as __cl_derived',
    hasRegions && 'region as __cl_region',
    ir.imports.some((i) => i.lazy && all.some((n) => n.kind === 'component' && n.name === i.name)) && 'lazy as __cl_lazy',
    all.some((n) => n.kind === 'if' && n.block >= 0 && n.branches.some((b) => lazyIn(ir, b.nodes).length)) && 'lazyBranch as __cl_lazyBranch',
    placed(all) && 'contextAt as __cl_cxAt',
    all.some((n) => n.kind === 'component' && (n.children.length > 0 || n.fills.some((f) => !f.params))) && 'untrack as __cl_untrack',
    all.some((n) => n.kind === 'component' && !!n.models?.length) && 'model as __cl_model',
    all.some((n) => n.kind === 'component' && !!n.listens?.length) && 'listen as __cl_listen',
    all.some((n) => n.kind === 'use') && 'use as __cl_useOn',
    ir.sends && 'emit as __cl_emit',
    ir.sends && 'declare as __cl_declare',
    ir.provides && 'provideOn as __cl_provideOn',
    kinds.has('model') && 'modelInput as __cl_modelInput',
    (ir.inputs.some((i) => kinds.has('input') || i.model) || script.includes('__cl_batch(') || !!ir.passedBound) && 'batch as __cl_batch',
    // Branch and row HTML is rendered in the browser with the same helpers as on the server.
    rendersHtml && 'escape as __cl_escape',
    rendersHtml && all.some((n) => n.kind === 'attr' && n.name !== '...' && !n.prop?.only) && 'attrHtml as __cl_attrHtml',
    // The root's spread of passed attributes (#463) is rendered by the server only: no spreadHtml for it here.
    rendersHtml && all.some((n) => n.kind === 'attr' && n.name === '...' && !('expr' in n.value && n.value.expr === '__cl_attrs')) && 'spreadHtml as __cl_spreadHtml',
    // #825: an island's @if or component root takes the passed attributes in the branches the browser renders
    rendersHtml && !!ir.passedBound && all.some((n) => n.kind === 'attr' && n.name === '...' && 'expr' in n.value && n.value.expr === '__cl_attrs') && 'passedHtml as __cl_passedHtml',
    rendersHtml && hasBlocks && 'blockHtml as __cl_blockHtml',
    rendersHtml && hasFors && 'forHtml as __cl_forHtml',
    hasRegions && 'regionHtml as __cl_regionHtml',
    all.some((n) => (n.kind === 'attr' && JSON.stringify(n.value).includes('__cl_classValue(')) || (n.kind === 'component' && !!n.classExpr)) && 'classValue as __cl_classValue',
    all.some((n) => n.kind === 'attr' && n.name !== '...' && !!n.base) && 'baseUrl as __cl_baseUrl',
    all.some((n) => n.kind === 'attr' && n.name === '...' && !!n.base) && 'baseAttrs as __cl_baseAttrs',
    all.some((n) => (n.kind === 'attr' && (rendersHtml || !n.own) && JSON.stringify(n.value).includes('__cl_styleValue(')) || (rendersHtml && n.kind === 'component' && JSON.stringify(n.props).includes('__cl_styleValue('))) && 'styleValue as __cl_styleValue',
  ].filter((name) => name && !own.has(name)) // a name the script imports itself (#1129): its import binds it

  let out = used.length ? `import { ${used.join(', ')} } from 'clarusjs/runtime'\n` : ''
  // @transition (motion phase 2): its own block, from a module only the islands that use it load.
  const motion = [
    all.some((n) => (n.kind === 'if' || n.kind === 'await') && n.transition && n.block >= 0) && 'transitionBlock as __cl_tb',
    all.some((n) => n.kind === 'for' && n.transition && n.block >= 0) && 'transitionFor as __cl_tf',
  ].filter(Boolean)
  if (motion.length) out += `import { ${motion.join(', ')} } from 'clarusjs/motion'\n`
  if (hot) out += `import { swap as __cl_swap } from ${JSON.stringify(hot)}\n`
  // Child components render in the browser too (in branches, rows and regions): import their server render
  // functions through the plugin's ?render query.
  const usedComponents = new Set(all.flatMap((n) => (n.kind === 'component' ? [n.name] : [])))
  for (const imp of ir.imports) {
    if (!usedComponents.has(imp.name)) continue
    // #1315: a ?lazy child arrives by import() when a branch first needs it (runtime/lazy.ts)
    if (imp.lazy) out += `const ${renderName(imp.name)} = __cl_lazy(() => import('${imp.from}?render')${imp.lazy === 'idle' ? ', true' : ''})\n`
    else out += `import { render as ${renderName(imp.name)} } from '${imp.from}?render'\n`
  }
  for (const d of ir.dataImports) { const clause = valueClause(d.clause); if (clause) out += `import ${clause} from '${d.from}'\n` }
  // #1263: row templates: the fills load with the island (the loader waits for ready()), rows render through them
  if (ir.rowSlots) out += `import { loadFills as __cl_loadFills, rowSlot as __cl_rowSlot, rowSlotIn as __cl_rowSlotIn } from 'clarusjs/runtime'\nexport { __cl_loadFills as ready }\n`
  if (all.some((n) => n.kind === 'connect')) {
    out += `import { connect as __cl_connect } from 'clarusjs/forms'\n`
    // The steps code with the island, when its template has steps; steps from elsewhere, the engine loads (forms/steps.ts).
    // ponytail: any mention of data-cl-step in the template counts (a code sample's text too): an import too many, never one too few.
    if (JSON.stringify(ir.nodes).includes('data-cl-step')) out += `import 'clarusjs/forms/steps'\n`
  }
  for (const line of ir.scriptImports) out += `${line}\n`
  // Declared under an internal name and exported as attach (#1861): the script's imports sit beside it
  out += `\nfunction __cl_attach(__cl_root, __cl_props = {}, __cl_state) {\n`
  out += `  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";\n`
  // The passed attributes its root's own bindings would overwrite (#830 P3): the server ships them for this.
  if (ir.passedBound) out += `  let __cl_attrs = __cl_props.__cl_attrs ?? {};\n`
  // defAttrs() (#825 P5): a read-only signal of the passed attributes, set again by the update below.
  if (ir.attrs) out += `  const ${ir.attrs} = __cl_signal(__cl_props.__cl_attrs ?? {});\n`
  // ponytail: the data-cl- marks written on this island's tag reach a component root on the server only (the browser
  // doesn't have them when it re-renders it); upgrade path: ship them with __cl_attrs.
  if (all.some((n) => n.kind === 'component' && n.marks?.some((m) => m.expr.includes('__cl_opts')))) out += `  const __cl_opts = undefined;\n`
  if (ir.sends) out += `  __cl_declare(__cl_root, ${JSON.stringify(ir.sendNames)});\n`
  // emit('name', value, { reason, event }) (#442): false when the parent cancelled it.
  if (ir.sends) out += `  const emit = (name, value, info) => __cl_emit(__cl_root, name, value, info);\n`
  // Its contexts: the values the server rendered it with, sent with its props (a snapshot: a providing island's later
  // changes don't reach it). The children it re-renders get those and what it provides itself (#465).
  // ponytail: context it doesn't read itself isn't sent, so it can't pass that on to children it re-renders.
  out += contextLines(ir, '__cl_props.__cl_cx')
  // $slots: the server's, sent with the state (the browser has no slot content of its own).
  if (ir.slots) out += `  const $slots = __cl_state?.$slots ?? {};\n`
  // What it provides, for content another island re-renders inside it (#465).
  if (ir.provides) out += `  __cl_provideOn(__cl_root, __cl_cx);\n`
  // Its own context, for rows and branches it renders: they add what islands around them provide (#864).
  if (placed(walk(ir.nodes))) out += `  const __cl_own = __cl_cx;\n`
  // Inputs: read-only signals (writes are compile errors), set from props now and by the returned update.
  const inputs = ir.inputs.filter((i) => ['input', 'model'].includes(ir.signals.get(propLocal(ir, i.name)) ?? ''))
  const value = (i: (typeof inputs)[number], from: string) => {
    const read = propKey(i.name) === i.name ? `${from}.${i.name}` : `${from}[${propKey(i.name)}]` // 'data-x'
    return i.default === undefined ? read : `${read} === undefined ? (${rewriteClientExpr(i.default, signals)}) : ${read}`
  }
  // A @model input writes to the parent island (a cl:model event); new props set it with own().
  for (const i of inputs) {
    out += i.model
      ? `  const ${propLocal(ir, i.name)} = __cl_modelInput(__cl_root, ${JSON.stringify(i.name)}, ${value(i, '__cl_props')}${i.options ? `, ${i.options}` : ''});\n`
      : `  const ${propLocal(ir, i.name)} = state(${value(i, '__cl_props')});\n`
  }
  out += inputsLine({ ...ir, inputs: ir.inputs.filter((i) => !inputs.includes(i)) })
  // defProps<T>(): an object of getters, so props.name reads the input's current value (and tracks it in effects)
  if (ir.props) out += `  const ${ir.props.name} = { ${ir.props.keys.map((k) => `get ${propKey(k)}() { return ${rewriteClientExpr(propLocal(ir, k), signals)} }`).join(', ')} };\n`
  // the script's copy, for its source map (#884 P2)
  if (ir.script) { track.script = script; track.emitted = indentScript(script); out += track.emitted }
  const lines = wiring(ir, ir.nodes, undefined, '__cl_root', signals, 0)
  if (lines.length) out += '\n' + lines.map((l) => `  ${l};\n`).join('')
  // New props from a parent island: each input follows (the loader keeps this, and the parent calls it in place).
  // All at once (a batch): an effect reading two inputs never sees one updated and the other not.
  // Dev (#53): the island's state, read by the next version of this module when the file changes (runtime/hot.ts).
  if (hot) out += `  __cl_root.__cl_hot = () => ({ ${[...ir.signals].filter(([, kind]) => kind === 'state').map(([name]) => `${name}: ${name}.get()`).join(', ')} });\n`
  // The passed attributes too (#830 P3): the loader has set the new ones on the root; the bindings write them from now.
  const passed = (ir.passedBound ? '    __cl_attrs = __cl_p.__cl_attrs ?? {};\n' : '') + (ir.attrs ? `    ${ir.attrs}.set(__cl_p.__cl_attrs ?? {});\n` : '')
  if (inputs.length || passed) out += `  return (__cl_p) => __cl_batch(() => {\n${passed}${inputs.map((i) => `    ${propLocal(ir, i.name)}.${i.model ? 'own' : 'set'}(${value(i, '__cl_p')});\n`).join('')}  });\n`
  out += '}\nexport { __cl_attach as attach }\n'
  // Accepts its own updates: the new version swaps the island in place, keeping its state (one line, dev only).
  if (hot) out += `\nif (import.meta.hot) { import.meta.hot.accept(); if (import.meta.hot.data.cl) __cl_swap(import.meta.url); import.meta.hot.data.cl = 1 }\n`
  // #1299: a change in place to a state, compiled to a copy along its path (in the script or a handler).
  if (out.includes('__cl_row(')) out = `import { row as __cl_row } from 'clarusjs/runtime'\n${out}`
  if (out.includes('__cl_is(')) out = `import { is as __cl_is } from 'clarusjs/runtime'\n${out}`
  if (out.includes('__cl_write(')) out = `import { write as __cl_write } from 'clarusjs/runtime'\n${out}`
  if (out.includes('__cl_same(')) out = `import { same as __cl_same } from 'clarusjs/runtime'\n${out}`
  return out
}

// Events that bubble: a row's handler for one is found once the row is wired on the way down (capture), lazily
const BUBBLING = new Set('click dblclick auxclick contextmenu input change submit reset keydown keyup keypress pointerdown pointerup pointerover pointerout mousedown mouseup mouseover mouseout focusin focusout wheel touchstart touchend touchmove dragstart dragend dragover dragenter dragleave drop beforeinput copy cut paste'.split(' '))
// Globals a row's hole may read without making its reads unknown
const PURE = new Set('Math Number String Boolean JSON Intl Date Array Object undefined NaN Infinity isNaN isFinite parseInt parseFloat encodeURIComponent'.split(' '))
/**
 * #1301 P9: a @for row the server rendered can wait to be wired when its wiring is only holes, attributes and events
 * of bubbling types, and its holes and attributes read only the row, outer signals and plain globals: what then wires
 * it is known. `{ on, deps, sel }`: the event types, the outer reads, and the `__cl_is(S, row.KEY)` ones (only the
 * rows with S's old and new value wire). Null: wired at once.
 */
function lazyRow(wire: string[], item: string, local: Set<string>, outer: Signals): string | null {
  const on = new Set<string>(), deps = new Set<string>(), sel = new Map<string, string>()
  for (const line of wire) {
    const l = unmark(line).trim()
    const ev = /^__cl_on\(__cl_c\d+, \d+, "([\w.]+)"/.exec(l)
    if (ev) { const t = ev[1]!.split('.')[0]!; if (!BUBBLING.has(t)) return null; on.add(t); continue }
    if (/^const __cl_h = __cl_holes\(__cl_c\d+\);?$/.test(l)) continue
    // An attribute the browser changes too (a click checks a box): waking the row at that event would write the old
    // value back before its handler runs, so the row is wired at once
    if (/^__cl_attr\(__cl_c\d+, \d+, "(checked|value|selected|indeterminate|open)"/.test(l)) return null
    const fx = /^(?:__cl_text\(__cl_h\[\d+\]|__cl_attr\(__cl_c\d+, \d+, "[^"]+"), \(\) => ([\s\S]*)\);?$/.exec(l) ?? /^const \$\w+ = __cl_derived\(\(\) => ([\s\S]*)\);?$/.exec(l)
    if (!fx) return null
    let body = fx[1]!.replace(new RegExp(`__cl_is\\((${ID}), ${item}\\.get\\(\\)((?:\\.${ID})+)\\)`, 'g'), (_, s: string, k: string) => { if (!outer.has(s)) return _; sel.set(s, k); return 'false' })
    body = body.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""') // strings say nothing about reads
    for (const [, name] of body.matchAll(new RegExp(`(?<![\\w$.])(${ID})`, 'g'))) {
      if (name!.startsWith('__cl_') && ['__cl_classValue', '__cl_styleValue'].includes(name!) || local.has(name!) || PURE.has(name!) || /^(true|false|null|typeof|void|in|of|instanceof|new)$/.test(name!)) continue
      if (!outer.has(name!) || !body.includes(`${name}.get()`)) return null
      deps.add(name!)
    }
  }
  if (!on.size && !deps.size && !sel.size) return null
  return `{ on: ${JSON.stringify([...on])}, deps: () => { ${[...deps].map((d) => `${d}.get(); `).join('')}}, sel: [${[...sel].map(([s, k]) => `[${s}, (${item}) => ${item}${k}]`).join(', ')}] }`
}

const ID = '[A-Za-z_$][\\w$]*'
/**
 * #1301 P6: in a row's wiring, `row.KEY === S` (or `S === row.KEY`, or `!==`), S a signal from outside the row, as
 * `__cl_is(S, row.KEY)`: a change of S re-runs the two rows whose answer changed, not every row. Only where the
 * comparison is a whole operand (nothing binding tighter on either side: `row.id + 1 === s` stays).
 */
function selects(line: string, item: string, outer: Signals): string {
  const key = `${item}\\.get\\(\\)((?:\\.${ID})+)`
  const re = new RegExp(`(?:${key} (===|!==) (${ID})\\.get\\(\\)|(${ID})\\.get\\(\\) (===|!==) ${key})`, 'g')
  return line.replace(re, (all, k1, op1, s1, s2, op2, k2, at: number, src: string) => {
    const s = s1 ?? s2
    const before = unmark(src.slice(0, at)).trimEnd() // a hole's markers (#884) bind nothing
    const after = unmark(src.slice(at + all.length)).trimStart()
    const free = (!before || /(?:[(,?:{[]|&&|\|\||=>|\breturn)$/.test(before)) && (!after || /^(?:[),:}\];\n]|\?(?!\.)|&&|\|\|)/.test(after))
    if (s === item || !outer.has(s) || !free) return all
    return `${(op1 ?? op2) === '!==' ? '!' : ''}__cl_is(${s}, ${item}.get()${k1 ?? k2})`
  })
}

/** Rewrites expressions for the browser: reads of `signals` become `.get()`. */
function rewriter(signals: Signals): Rewriter {
  return {
    expr: (e) => rewriteClientExpr(e, signals),
    without: (names) => rewriter(new Map([...signals].filter(([name]) => !names.includes(name)))),
  }
}

/**
 * Code that wires one scope: the top level, an @if branch, a @for row or @empty content. Holes, attributes and
 * events directly in `nodes` are wired here; nested blocks and lists get their own calls, whose branches and rows
 * wire themselves. `ctx` names the island (top level) or the row range the scope's markers are looked up in.
 */
// caps: for a component's content, the variable each nested component's fill captured its context in (#1783).
/** The render names of the ?lazy children in `nodes` (#1315). */
function lazyIn(ir: ComponentIR, nodes: IRNode[]): string[] {
  const lazy = new Set(ir.imports.filter((i) => i.lazy).map((i) => i.name))
  return [...new Set(walk(nodes).flatMap((x) => (x.kind === 'component' && lazy.has(x.name) ? [renderName(x.name)] : [])))]
}

function wiring(ir: ComponentIR, scoped: IRNode[], scope: string | undefined, ctx: string, outer: Signals, depth: number, caps?: Map<IRNode, string>): string[] {
  // A value read once (a `let`) is a derived signal here, and what's inside it is wired in this scope.
  const lets: Extract<IRNode, { kind: 'let' }>[] = []
  const flat = (list: IRNode[]): IRNode[] => list.flatMap((n) => (n.kind === 'let' ? (lets.push(n), flat(n.nodes)) : n.kind === 'ids' ? flat(n.nodes) : [n]))
  const nodes = flat(scoped)
  const signals: Signals = lets.length ? new Map([...outer, ...lets.map((l) => [l.name, 'derived'] as const)]) : outer
  const rw = rewriter(signals)
  // #1315: an @if with a ?lazy child in a branch switches to it once the child is in (runtime/lazy.ts lazyBranch)
  const which = (n: Extract<IRNode, { kind: 'if' }>) => {
    const deps = n.branches.map((b) => lazyIn(ir, b.nodes))
    if (!deps.some((d) => d.length)) return `() => ${whichExpr(n, rw)}`
    return `__cl_lazyBranch(() => ${whichExpr(n, rw)}, [${deps.map((d) => (d.length ? `[${d.join(', ')}]` : '0')).join(', ')}]${n.placeholder ? `, ${n.branches.length}` : ''})`
  }
  const lines: string[] = lets.map((l) => `const ${l.name} = __cl_derived(() => ${wrapExpr(rw.expr(l.expr))})`)
  const holes = nodes.filter((n) => n.kind === 'hole' && n.reactive) as Extract<IRNode, { kind: 'hole' }>[]
  // #1961: a row template's range, in its own hole: rendered again through the fill when the data it passes changes
  const rowSlots = nodes.filter((n) => n.kind === 'slot' && n.row) as Extract<IRNode, { kind: 'slot' }>[]
  if (holes.length || rowSlots.length) lines.push(`const __cl_h = __cl_holes(${ctx})`)
  for (const h of [...holes].sort((a, b) => a.index - b.index)) lines.push(`__cl_text(__cl_h[${h.index}], () => ${mark(h.at, wrapExpr(rw.expr(h.expr)))})`)
  for (const n of rowSlots) lines.push(`__cl_rowSlotIn(__cl_h[${n.index}], () => ${htmlExpr([n], rw)})`)
  for (const a of nodes) {
    if (a.kind === 'attr' && a.reactive && a.name === '...') lines.push(`__cl_spread(${ctx}, ${a.index}, () => ${a.base ? `__cl_baseAttrs(${JSON.stringify(a.base)}, ${attrValueExpr(a.value, rw.expr)})` : attrValueExpr(a.value, rw.expr)}, ${JSON.stringify(a.skip ?? [])}, ${JSON.stringify(a.tag)})`)
    else if (a.kind === 'attr' && a.reactive && a.prop) lines.push(`__cl_prop(${ctx}, ${a.index}, ${JSON.stringify(a.prop.name)}, () => ${mark(a.at, attrValue(a, rw.expr))}${a.prop.custom ? ', 1' : ''})`)
    else if (a.kind === 'attr' && a.reactive && a.own) lines.push(`__cl_styleProps(${ctx}, ${a.index}, { ${a.own.map(([k, e]) => `${JSON.stringify(k)}: () => ${wrapExpr(rw.expr(e))}`).join(', ')} })`)
    else if (a.kind === 'attr' && a.reactive) lines.push(`__cl_attr(${ctx}, ${a.index}, ${JSON.stringify(a.name)}, () => ${mark(a.at, attrValue(a, rw.expr))}${tagArg(a)})`)
    if (a.kind === 'connect') lines.push(`__cl_connect(${ctx}, ${a.index}, () => ${wrapExpr(rw.expr(a.expr))})`)
    if (a.kind === 'use') lines.push(`__cl_useOn(${ctx}, ${a.index}, () => ${wrapExpr(rw.expr(a.expr))})`)
  }
  for (const e of ir.events.filter((ev) => ev.scope === scope)) {
    let body = rewriteClient(e.handler, signals).trim()
    // $values (#444): values() in runtime/dom.ts, unless the handler declares its own.
    if (/\$values\b/.test(e.handler) && !/\b(?:const|let|var)\s+\$values\b/.test(e.handler)) body = `const $values = __cl_values(__cl_el, $event); ${body}`
    const guard = guardCode(e.mods ?? [], e.type)
    const end = body.includes('//') ? '\n  ' : ' ' // a trailing line comment must not swallow the closing `})`
    const fn = `${handlerAwaits(e.handler) ? 'async ' : ''}(${/__cl_el\b/.test(guard + body) ? '$event, __cl_el' : '$event'}) => { ${guard}${mark(e.at, body)}${end}}`
    lines.push(`__cl_on(${ctx}, ${e.index}, ${JSON.stringify(e.type + (e.mods?.some((m) => m.toLowerCase() === 'passive') ? '.passive' : ''))}, ${e.mods?.some((m) => m.toLowerCase() === 'once') ? `((__cl_done) => ${fn})(false)` : fn})`)
  }
  const fn = (args: string, inner: string[]) =>
    inner.length ? `(${args}) => {\n${inner.map((l) => `      ${l};`).join('\n')}\n    }` : `(${args}) => {}`
  for (const n of nodes) {
    if (n.kind === 'component' && n.region >= 0) {
      const content = [...n.children, ...n.fills.flatMap((f) => f.nodes)]
      // (__cl_cx): the context the runtime finds for the region, with what islands holding it provide (#465). The
      // components in its content are wired with the context their fill rendered with (__cl_fN_K, one per fill): an
      // island in it that hasn't attached yet (a row the browser just rendered) has provided nothing the runtime can
      // find (#1783).
      const fills: [string, IRNode[]][] = [['default', n.children], ...n.fills.map((f) => [f.name, f.nodes] as [string, IRNode[]])]
      const inside = new Map<IRNode, string>()
      const within = (list: IRNode[]): IRNode[] => list.flatMap((x) => (x.kind === 'let' || x.kind === 'ids' ? within(x.nodes) : [x]))
      fills.forEach(([, list], k) => { for (const x of within(list)) if (x.kind === 'component' && x.region >= 0) inside.set(x, `__cl_f${n.region}_${k}`) })
      const inner = wiring(ir, content, `c${n.region}`, ctx, signals, depth, inside)
      const used = new Set([...inside.values()].filter((v) => inner.some((l) => l.includes(v))))
      for (const v of used) lines.push(`let ${v}`)
      const capture = (fill: string) => { const v = `__cl_f${n.region}_${fills.findIndex(([name]) => name === fill)}`; return used.has(v) ? v : undefined }
      lines.push(`__cl_region(${ctx}, ${n.region}, (__cl_cx) => ${componentCall(n, rw, undefined, capture)}, ${fn('', inner)}, ${caps?.get(n) ? `${caps.get(n)} ?? __cl_cx` : "__cl_cx"})`)
      // [(x)]: the child island's writes to its @model x come back here and update this island's state.
      for (const m of n.models ?? []) lines.push(`__cl_model(${ctx}, ${n.region}, ${JSON.stringify(m.name)}, (__cl_v) => { ${rewriteClient(m.set, signals).trim()} })`)
      // (name)="…": the child island's emit('name', …) (#442).
      for (const l of n.listens ?? []) {
        const body = rewriteClient(l.handler, signals).trim()
        // The bound component's island name (its file's, as the server writes it in c): its contract decides.
        const from = ir.imports.find((i) => i.name === n.name)?.from ?? ''
        const bound = (from.split(/[\\/]/).pop() ?? '').replace(/\.tscl$/, '').replace(/[^\w-]/g, '')
        lines.push(`__cl_listen(${ctx}, ${n.region}, ${JSON.stringify(l.name)}, ${handlerAwaits(l.handler) ? 'async ' : ''}($event, $info) => { ${body}${body.includes('//') ? '\n  ' : ' '}}, ${JSON.stringify(bound)})`)
      }
    }
    // An @if on $slots alone (fixed): the server chose its branch, so only that branch's parts are wired.
    if (n.kind === 'if' && n.fixed) {
      const wired = n.branches.map((b, i) => wiring(ir, b.nodes, `${n.fixed}.${i}`, ctx, signals, depth))
      if (wired.some((w) => w.length)) lines.push(n.branches.map((b, i) => {
        const body = `{\n${wired[i]!.map((l) => `      ${l};`).join('\n')}\n    }`
        return b.cond === null ? body : `if (${mark(b.at, wrapExpr(rw.expr(b.cond)))}) ${body}`
      }).join(' else '))
    }
    if (n.kind === 'if' && n.block >= 0) {
      const all = n.placeholder ? [...n.branches, { cond: null, nodes: n.placeholder }] : n.branches
      const branches = all.map((b, i) =>
        `    { html: ${atPlace(b.nodes, '', htmlExpr(b.nodes, rw))}, wire: ${fn('', wiring(ir, b.nodes, `${n.block}.${i}`, ctx, signals, depth))} },`)
      if (n.transition) {
        const arg = (x: string | null, none: string) => (x === null ? none : wrapExpr(rw.expr(x)))
        lines.push(`__cl_tb(${ctx}, ${n.block}, ${which(n)}, [\n${branches.join('\n')}\n  ], ${arg(n.transition.name, '"cl"')}, ${arg(n.transition.options, 'undefined')})`)
      } else lines.push(`__cl_block(${ctx}, ${n.block}, ${which(n)}, [\n${branches.join('\n')}\n  ])`)
    }
    if (n.kind === 'await' && n.block >= 0) {
      // The promise's state (0 pending, 1 then, 2 catch) drives an ordinary block; @then / @catch get the value.
      const a = `__cl_a${n.block}`
      lines.push(`const ${a} = __cl_awaited(() => ${mark(n.at, wrapExpr(rw.expr(n.expr)))}${n.catch ? '' : `, ${ctx}`})`)
      const named = (b: { name: string; nodes: IRNode[] } | null, k: number) => {
        if (!b) return `    { html: () => "", wire: () => {} },`
        const plain = rw.without([b.name])
        const wire = wiring(ir, b.nodes, `${n.block}.${k}`, ctx, new Map([...signals].filter(([name]) => name !== b.name)), depth)
        return `    { html: ${atPlace(b.nodes, '', `((${b.name}) => ${htmlExpr(b.nodes, plain)})(${a}.v())`)}, wire: ${fn('', wire.length ? [`const ${b.name} = ${a}.v()`, ...wire] : [])} },`
      }
      const branches = [`    { html: ${atPlace(n.pending, '', htmlExpr(n.pending, rw))}, wire: ${fn('', wiring(ir, n.pending, `${n.block}.0`, ctx, signals, depth))} },`, named(n.then, 1), named(n.catch, 2)]
      // With @transition (#909): the same three branches through clarusjs/motion, pending → then or catch animated.
      if (n.transition) {
        const arg = (x: string | null, none: string) => (x === null ? none : wrapExpr(rw.expr(x)))
        lines.push(`__cl_tb(${ctx}, ${n.block}, () => ${a}.k(), [\n${branches.join('\n')}\n  ], ${arg(n.transition.name, '"cl"')}, ${arg(n.transition.options, 'undefined')})`)
      } else lines.push(`__cl_block(${ctx}, ${n.block}, () => ${a}.k(), [\n${branches.join('\n')}\n  ])`)
    }
    if (n.kind === 'for' && n.block >= 0) {
      // In row HTML `item` and `$index` are plain values; while wiring a row they are that row's signals.
      const rowCtx = `__cl_c${depth + 1}`
      // The derived names ($first, $last, $even, $odd) are derived signals in the wiring, from $index and $count.
      const names = rowNames(n, ir.events)
      const derivedNames = names.filter((x) => x !== '$count')
      const loop = [n.item, '$index', ...(names.length ? ['$count'] : [])]
      // The row's item is read-only here: a change in place to it isn't compiled to a write (#1299), the list's own is.
      const aliasKind = (of: string) => (of === '$index' || of === '$count' ? 'state' as const : 'derived' as const)
      const rowSignals: Signals = new Map([...signals, ...loop.map((name) => [name, name === n.item ? 'derived' : 'state'] as const), ...derivedNames.map((name) => [name, 'derived'] as const), ...n.aliases.map((a) => [a.name, aliasKind(a.of)] as const)])
      const plain = rw.without([n.item, ...FOR_IMPLICIT, ...n.aliases.map((a) => a.name)])
      const key = n.track === null ? '$index' : mark(n.trackAt, wrapExpr(plain.expr(n.track)))
      const wire = [...rowDerived(n, ir.events), ...wiring(ir, n.nodes, `f${n.block}`, rowCtx, rowSignals, depth + 1)].map((l) => selects(l, n.item.trim(), signals))
      const cx = places(n.nodes)
      const later = n.transition ? null : lazyRow(wire, n.item.trim(), new Set([...rowSignals.keys()].filter((x) => !signals.has(x) || loop.includes(x) || derivedNames.includes(x))), signals)
      const row = `{\n    html: ${atPlace(n.nodes, rowParams(n, cx, true), htmlExpr(n.nodes, plain), cx)},\n    wire: ${fn(`${rowCtx}, ${loop.join(', ')}`, wire)},${later ? `\n    lazy: ${later},` : ''}\n  }`
      const empty = n.empty
        ? `{\n    html: ${atPlace(n.empty, '', htmlExpr(n.empty, rw))},\n    wire: ${fn(rowCtx, wiring(ir, n.empty, `f${n.block}e`, rowCtx, signals, depth + 1))},\n  }`
        : 'null'
      // track may name $index by an alias (let at = $index): bound in the key's parameters too.
      const keyParams = [n.item, '$index', ...n.aliases.filter((a) => a.of === '$index').map((a) => `${a.name} = $index`)].join(', ')
      if (n.transition) {
        const arg = (x: string | null, none: string) => (x === null ? none : wrapExpr(rw.expr(x)))
        lines.push(`__cl_tf(${ctx}, ${n.block}, () => ${mark(n.listAt, wrapExpr(rw.expr(n.list)))}, (${keyParams}) => ${key}, ${row}, ${empty}, ${arg(n.transition.name, '"cl"')}, ${arg(n.transition.options, 'undefined')})`)
      } else lines.push(`__cl_for(${ctx}, ${n.block}, () => ${mark(n.listAt, wrapExpr(rw.expr(n.list)))}, (${keyParams}) => ${key}, ${row}, ${empty})`)
    }
  }
  return lines
}
