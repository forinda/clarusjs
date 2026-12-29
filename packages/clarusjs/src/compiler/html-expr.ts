// One JS string expression for a list of IR nodes, shared by the server emitter (render) and the client emitter
// (HTML for @if branches and @for rows rendered in the browser).
import { FOR_IMPLICIT } from './parse.ts'
import type { IRNode } from './ir.ts'
import { mark, renderName } from './shared.ts'
import { DROP_FALSE } from './class-style.ts'
import { wrapExpr } from './script.ts'

/**
 * How a template expression becomes code. On the server it is used as written; in the browser signal reads become
 * `.get()`. Inside a @for row's HTML, the row's `item` and `$index` are plain parameters, hence `without()`.
 */
export type Rewriter = { expr(e: string): string; without(names: string[]): Rewriter }
export const asWritten: Rewriter = { expr: (e) => e, without: () => asWritten }

/**
 * Server output only (#430): `island` is the component's name when it's an island, null when it isn't. Outside
 * islands, a level that calls a component or places a slot joins its parts with __cl_join (a string, or a promise
 * when an awaiting component is in it); inside an island, a component call is checked not to be a promise.
 */
/** `browser`: a render module that runs in the browser (renderImports), or names that would shadow them: no located @for helpers (#842 P7 review). */
export type ServerCtx = { island: string | null; top?: boolean; browser?: boolean; /** #825 P6: root classes through the app's classMerge */ merge?: boolean; /** #1263: the URL of a numbered fill's browser module (row templates) */ fillUrl?: (index: number) => string | undefined }

/** Could this HTML be a promise: does it call a component or place a slot (whose content may await)? */
const mayWait = (nodes: IRNode[]) => walk(nodes).some((n) => n.kind === 'component' || n.kind === 'slot' || (n.kind === 'await' && n.block < 0))

export function htmlExpr(nodes: IRNode[], rw: Rewriter = asWritten, top?: ServerCtx): string {
  // An island's own level (top) joins its parts when it places a slot: the content may await (#430, #465).
  const ctx = top?.top ? { island: top.island, browser: top.browser, merge: top.merge, fillUrl: top.fillUrl } : top
  const parts = nodes.map((n) => {
    // A root attribute a parent may pass (#830 P3): on the server, left out when one is passed (passedHtml renders it).
    if (n.kind === 'static') return n.unless && ctx ? `(${JSON.stringify(n.unless)} in __cl_attrs ? "" : ${JSON.stringify(n.html)})` : JSON.stringify(n.html)
    // The fill (called with what the slot passes, when it takes data: #455), or the fallback.
    if (n.kind === 'slot') {
      // #1263: a row template, in the browser: the fill's module renders it (runtime/row-fills.ts), else the fallback
      // #1961: in a hole of its own, which the row's wiring re-renders when the data it passes changes
      if (n.row && !ctx) return `("<!--[${n.index}-->" + __cl_rowSlot(__cl_root, ${JSON.stringify(n.name)}, { ${n.props.map((p) => `${p.name === '__proto__' ? '["__proto__"]' : p.name}: ${wrapExpr(rw.expr(p.expr))}`).join(', ')} }, () => ${n.fallback.length ? htmlExpr(n.fallback, rw) : '""'}) + "<!--]-->")`
      const data = n.props.length ? `{ ${n.props.map((p) => `${p.name === '__proto__' ? '["__proto__"]' : p.name}: ${wrapExpr(rw.expr(p.expr))}`).join(', ')} }` : 'undefined'
      const placed = `__cl_slot(__cl_slots?.[${JSON.stringify(n.name)}], ${data}, () => ${n.fallback.length ? htmlExpr(n.fallback, rw, ctx) : '""'}, __cl_cx)`
      // In an island, its slot range (#465): the content in it is the outer island's (runtime/dom.ts owner()).
      return ctx?.island ? `__cl_join([${n.row ? `"<!--[${n.index}-->", ` : ''}"<!--[s-->", ${placed}, "<!--]s-->"${n.row ? ', "<!--]-->"' : ''}])` : placed
    }
    // #1570: the content's ids in their own space (a persisted element's key, or the swap region); in the browser, as is.
    if (n.kind === 'ids') return idSpace(n.key && wrapExpr(rw.expr(n.key)), htmlExpr(n.nodes, rw, top), ctx) // the same level: top too
    if (n.kind === 'connect' || n.kind === 'use') return '""' // its marker is static; the browser connects it
    // Read once, by its name, for the nodes inside (a plain value there, even where the browser's wiring has a signal).
    if (n.kind === 'let') return `((${n.name}) => ${htmlExpr(n.nodes, rw.without([n.name]), ctx)})(${wrapExpr(rw.expr(n.expr))})`
    // The attributes passed to this component (#463), on its root.
    if (n.kind === 'attr' && n.name === '...' && 'expr' in n.value && n.value.expr === '__cl_attrs') return `__cl_passedHtml(${n.base ? `__cl_baseAttrs(${JSON.stringify(n.base)}, __cl_attrs)` : '__cl_attrs'}, ${JSON.stringify((n.skip ?? []).filter((x) => x !== 'engine' && x !== 'use' && !x.includes('.')))})` // the root's own attributes win (@extends passes any of its element's); [engine], [use], [class.x] aren't attributes
    if (n.kind === 'attr' && n.name === '...') return `__cl_spreadHtml(${n.base ? `__cl_baseAttrs(${JSON.stringify(n.base)}, ${attrValueExpr(n.value, rw.expr)})` : attrValueExpr(n.value, rw.expr)}, ${JSON.stringify(n.skip ?? [])}, ${JSON.stringify(n.tag)}${rw === asWritten && n.where ? `, ${JSON.stringify(n.where)}` : ''})` // the place, for warnings: server code only
    if (n.kind === 'attr' && n.content) return '""' // a textarea's value (its text, after the tag) or a select's (its options' `selected`)
    // A property with no attribute (#1247: indeterminate, srcObject): only the browser sets it, an island on attach.
    if (n.kind === 'attr' && n.prop?.only) return '""'
    // A custom element's object or function is a property the browser sets (#831): no attribute for it.
    if (n.kind === 'attr' && n.prop?.custom) return `__cl_attrHtml(${JSON.stringify(n.name)}, ((__cl_v) => (typeof __cl_v === 'object' || typeof __cl_v === 'function' ? null : __cl_v))(${attrValue(n, rw.expr)})${tagArg(n)})`
    // #825 P6: a top-level element's class (it ends with the passed one, markRoots) through the app's classMerge
    if (n.kind === 'attr' && ctx?.merge && n.name === 'class' && 'parts' in n.value && (n.value.parts.at(-1) as { expr?: string })?.expr === '__cl_class') return `__cl_attrHtml("class", __cl_mergeClass(${attrValue(n, rw.expr)}, __cl_opts?.class))`
    if (n.kind === 'attr') return `__cl_attrHtml(${JSON.stringify(n.name)}, ${mark(n.at, attrValue(n, rw.expr))}${tagArg(n)})`
    if (n.kind === 'if') {
      if (n.block === -1) {
        // Outside islands: a plain choice, no markers.
        const last = n.branches[n.branches.length - 1]!
        let expr = last.cond === null ? `(${htmlExpr(last.nodes, rw, ctx)})` : '""'
        const conditional = last.cond === null ? n.branches.slice(0, -1) : n.branches
        for (const b of [...conditional].reverse()) expr = `(${mark(b.at, wrapExpr(rw.expr(b.cond!)))} ? (${htmlExpr(b.nodes, rw, ctx)}) : ${expr})`
        return expr
      }
      const branches = n.branches.map((b) => `() => ${htmlExpr(b.nodes, rw, ctx)}`).join(', ')
      return `__cl_blockHtml(${n.block}, ${whichExpr(n, rw)}, [${branches}])`
    }
    if (n.kind === 'await') {
      // In an island (server, and branch HTML in the browser): the pending branch; the browser swaps in the rest.
      if (n.block >= 0) return `__cl_blockHtml(${n.block}, 0, [() => ${htmlExpr(n.pending, rw, ctx)}])`
      // Outside islands the server awaits it: @then's HTML with the value, or @catch's with the error.
      const branch = (b: { name: string; nodes: IRNode[] } | null) => (b ? `(${b.name}) => ${htmlExpr(b.nodes, rw.without([b.name]), ctx)}` : 'null')
      return `__cl_awaitHtml(${mark(n.at, wrapExpr(rw.expr(n.expr)))}, ${branch(n.then)}, ${branch(n.catch)})`
    }
    if (n.kind === 'for') {
      // On the server, a list that isn't one and an error in a row say where the @for is (#842 P7); the browser's
      // runtime stays as it is (its bytes are counted).
      const at = JSON.stringify(n.at)
      const located = !!ctx && !ctx.browser
      const list = located ? `__cl_rows(${mark(n.listAt, wrapExpr(rw.expr(n.list)))}, ${at})` : mark(n.listAt, wrapExpr(rw.expr(n.list)))
      const plain = `(${rowParams(n)}) => ${htmlExpr(n.nodes, rw.without([n.item, ...FOR_IMPLICIT, ...n.aliases.map((a) => a.name)]), ctx)}`
      const row = located ? `__cl_row(${at}, ${plain})` : plain
      const empty = n.empty ? `() => ${htmlExpr(n.empty, rw, ctx)}` : 'null'
      // With track, each row's marker carries its key, for the browser to adopt rows by (#1753).
      const keyParams = [n.item, '$index', ...n.aliases.filter((a) => a.of === '$index').map((a) => `${a.name} = $index`)].join(', ')
      const keyFn = n.track === null ? '' : `(${keyParams}) => ${mark(n.trackAt, wrapExpr(rw.without([n.item, ...FOR_IMPLICIT, ...n.aliases.map((a) => a.name)]).expr(n.track)))}`
      const key = n.track === null ? '' : `, ${located ? `__cl_row(${at}, ${keyFn})` : keyFn}` // its track key runs first
      if (n.block >= 0) return `__cl_forHtml(${n.block}, ${list}, ${row}, ${empty}${key})`
      // Outside islands: a plain loop, no markers. Rows that may await are joined (a promise if one does).
      const rows = ctx && !ctx.island && mayWait(n.nodes) ? `__cl_join(__cl_l.map(${row}))` : `__cl_l.map(${row}).join("")`
      return `((__cl_l) => __cl_l.length ? ${rows} : ${n.empty ? `(${htmlExpr(n.empty, rw, ctx)})` : '""'})(${located ? list : `[...(${list} ?? [])]`})`
    }
    if (n.kind === 'component') {
      // #1570: a component written with data-cl-persist (a prop) or data-cl-swap (a mark) renders in that id space.
      const persist = n.props.find((p) => p.name.toLowerCase() === 'data-cl-persist')
      const swap = n.marks?.some((m) => m.name === 'data-cl-swap')
      const plain = persist || swap ? idSpace(persist ? wrapExpr(rw.expr(persist.expr)) : null, componentCall(n, rw, ctx), ctx) : componentCall(n, rw, ctx)
      // In an island: a child that awaits (a promise) is an error naming both, when the server renders it.
      const call = ctx?.island ? `__cl_sync(${plain}, ${JSON.stringify(n.name)}, ${JSON.stringify(ctx.island)})` : plain
      return n.region >= 0 ? `__cl_regionHtml(${n.region}, () => ${call})` : call
    }
    if (n.json) return `__cl_json(${mark(n.at, wrapExpr(rw.expr(n.expr)))})`
    const value = `__cl_escape(${mark(n.at, wrapExpr(rw.expr(n.expr)))})`
    return n.reactive ? `"<!--[${n.index}-->" + ${value} + "<!--]-->"` : value
  })
  if (ctx && (!ctx.island || (top?.top && nodes.some((n) => n.kind === 'slot'))) && mayWait(nodes)) return `__cl_join([${parts.join(', ')}])`
  return parts.length ? parts.join(' + ') : '""'
}

/** `render_child({ props }, { slots })` for a component node. */
export function componentCall(n: Extract<IRNode, { kind: 'component' }>, rw: Rewriter, ctx?: ServerCtx, capture?: (fill: string) => string | undefined): string {
  const props = n.props.map((p) => (p.name === '...' ? `...${wrapExpr(rw.expr(p.expr))}` : `${/^[A-Za-z_$][\w$]*$/.test(p.name) ? p.name : JSON.stringify(p.name)}: ${wrapExpr(rw.expr(p.expr))}`)).join(', ') // a spread first (#406); data-x quoted
  const slotsArg = slotsObject(n, rw, ctx, capture)
  // Render options: when to attach, and (for the forms engine) the path this component is bound to.
  // l: a call the framework writes, not a parent's tag (#1886 review): a page's layout (path, params), an island page
  // inside its layouts (its route data), and the layout call @clarusjs/content writes for a Markdown page, as
  // <cl-layout> (#1965: its title, description and path). Their props are never attributes a defAttrs() collects by every name.
  const opts = ['cx: __cl_cx', ...(n.name.startsWith('__cl_layout_') || n.name === '__cl_page' || n.name === 'cl-layout' ? ['l: 1'] : []), ...(ctx ? ['d: __cl_d'] : []), ...(n.attach ? [`attach: ${JSON.stringify(n.attach)}`] : []), ...(n.class || n.classExpr || n.passClass ? [`class: ${n.classExpr ? wrapExpr(rw.expr(n.classExpr)) : JSON.stringify(n.class ?? '')}${n.passClass ? ' + __cl_class' : ''}`] : []), ...(n.marks ? [`marks: { ${n.marks.map((m) => (m.name === '...' ? `...${m.expr}` : `${JSON.stringify(m.name)}: ${wrapExpr(rw.expr(m.expr))}`)).join(', ')} }`] : []), ...(n.paths ? [`paths: { ${n.paths.map((p) => `${JSON.stringify(p.name)}: ${wrapExpr(rw.expr(p.expr))}`).join(', ')} }`] : [])]
  if (opts.length) return `${renderName(n.name)}({ ${props} }, ${slotsArg ?? 'undefined'}, { ${opts.join(', ')} })`
  return slotsArg ? `${renderName(n.name)}({ ${props} }, ${slotsArg})` : `${renderName(n.name)}({ ${props} })`
}

/**
 * A component node's `{ slots }`: its content and fills, each a function of where it's placed; undefined for none.
 * `capture` (browser): for a fill (`default` for the content), the variable it stores the context it renders with in,
 * for the components in it (#1783); each fill has its own, as each may render inside a different provider.
 */
export function slotsObject(n: Extract<IRNode, { kind: 'component' }>, rw: Rewriter, ctx?: ServerCtx, capture?: (fill: string) => string | undefined): string | undefined {
  // In the browser, slot content is read untracked: it's wired in place (#523). A scoped fill stays tracked.
  const untracked = (body: string) => (ctx ? body : `__cl_untrack(() => ${body})`)
  // Forwarding a slot (#862: a fill holding only a <slot>, whitespace aside): filled, the outer fill (with what the
  // forwarding <slot> passes); unfilled, the forwarding <slot>'s fallback, or nothing, so the inner slot's shows.
  const fill = (params: string | undefined, nodes: IRNode[], name: string) => {
    const cap = capture?.(name)
    const head = `(${params ?? '_'}, __cl_cx) => ${cap ? `(${cap} = __cl_cx, ` : ''}`
    const end = cap ? ')' : ''
    const [fwd, more] = nodes.filter(filled)
    if (!ctx || more || fwd?.kind !== 'slot') return head + (params ? htmlExpr(nodes, rw, ctx) : untracked(htmlExpr(nodes, rw, ctx))) + end
    return `__cl_slots?.[${JSON.stringify(fwd.name)}] != null ? ${head}${htmlExpr([{ ...fwd, fallback: [] }], rw, ctx)} : ${fwd.fallback.some(filled) ? head + htmlExpr(fwd.fallback, rw, ctx) : 'undefined'}`
  }
  const slots = [
    ...(n.given ? [`...${n.given}`] : []), // first: what's written here wins
    // Content is a function of the context where it is placed (#465), and of what its slot passes (#455).
    ...(n.children.length ? [`"default": ${fill(undefined, n.children, 'default')}`] : []),
    ...n.fills.map((f) => {
      // #1263: on the server, a fill that takes data carries its browser module's URL, for an island's row template
      const url = ctx && !ctx.browser && f.index !== undefined ? ctx.fillUrl?.(f.index) : undefined
      const fn = fill(f.params, f.nodes, f.name)
      return `${JSON.stringify(f.name)}: ${url ? `__cl_fillAt(${fn}, ${JSON.stringify(url)})` : fn}`
    }),
  ]
  return slots.length ? `{ ${slots.join(', ')} }` : undefined
}

/** Server: `html`'s useId() ids from a persisted element's space (key), or the swap region's (null). Browser: `html`. */
const idSpace = (key: string | null, html: string, ctx?: ServerCtx) => (!ctx ? html : key === null ? `__cl_regionIds(() => ${html})` : `__cl_persistIds(${key}, () => ${html})`)

const filled = (n: IRNode) => n.kind !== 'static' || !!n.html.trim()

/** Index of the branch an @if picks: `(a ? 0 : b ? 1 : 2)`, or -1 when nothing matches and there is no @else. */
export function whichExpr(n: Extract<IRNode, { kind: 'if' }>, rw: Rewriter): string {
  let expr = n.branches[n.branches.length - 1]!.cond === null ? String(n.branches.length - 1) : '-1'
  for (let i = n.branches.length - 1; i >= 0; i--) {
    const { cond, at } = n.branches[i]!
    if (cond !== null) expr = `${mark(at, wrapExpr(rw.expr(cond)))} ? ${i} : ${expr}`
  }
  return `(${expr})`
}

/**
 * JS expression for an attribute's value: the bound expression, or the parts joined (null/undefined join as ''). In a
 * class, a false part is dropped too (#831): class="card {{ wide && 'wide' }}" is "card ", not "card false".
 */
export function attrValueExpr(value: Extract<IRNode, { kind: 'attr' }>['value'], rewrite: (e: string) => string, name?: string): string {
  if ('expr' in value) return `(${rewrite(value.expr)})`
  // Only a class with a written {{ }}: the scope class and a folded class (generated, __cl_) never hold false.
  const drop = name === 'class' && value.parts.some((p) => typeof p !== 'string' && !p.expr.startsWith('__cl_'))
  return `[${value.parts.map((p) => (typeof p === 'string' ? JSON.stringify(p) : `(${rewrite(p.expr)})`)).join(', ')}]${drop ? DROP_FALSE : ''}.join("")`
}

/** An attribute's value, through baseUrl() when it's a URL attribute under a base. */
export function attrValue(n: Extract<IRNode, { kind: 'attr' }>, rewrite: (e: string) => string): string {
  const value = attrValueExpr(n.value, rewrite, n.name)
  return n.base ? `__cl_baseUrl(${JSON.stringify(n.base)}, ${JSON.stringify(n.name)}, ${value})` : value
}

/** The element's tag, passed only for attributes whose meaning depends on it (SVG animation values). */
export function tagArg(n: Extract<IRNode, { kind: 'attr' }>): string {
  return ['to', 'from', 'values', 'by'].includes(n.name.toLowerCase()) ? `, ${JSON.stringify(n.tag)}` : ''
}

/** Every node, including those inside @if branches, @for bodies and component children. */
export function walk(nodes: IRNode[]): IRNode[] {
  return nodes.flatMap((n) => [
    n,
    ...(n.kind === 'if' ? [...n.branches.flatMap((b) => walk(b.nodes)), ...walk(n.placeholder ?? [])]
      : n.kind === 'await' ? [...walk(n.pending), ...walk(n.then?.nodes ?? []), ...walk(n.catch?.nodes ?? [])]
      : n.kind === 'for' ? [...walk(n.nodes), ...walk(n.empty ?? [])]
      : n.kind === 'component' ? [...walk(n.children), ...n.fills.flatMap((f) => walk(f.nodes))]
      : n.kind === 'slot' ? walk(n.fallback)
      : n.kind === 'let' || n.kind === 'ids' ? walk(n.nodes)
      : []),
  ])
}

const DERIVED: Record<string, string> = {
  $first: '$index === 0',
  $last: '$index === $count - 1',
  $even: '$index % 2 === 0',
  $odd: '$index % 2 === 1',
}
/** The @for implicit names a row's template uses, besides `$index`: `$count` and those derived from it. */
export function rowNames(n: Extract<IRNode, { kind: 'for' }>, events: { handler: string; scope?: string }[] = []): string[] {
  // Its template, and (in an island) the event handlers inside its rows: f<block>, f<block>.<nested>…
  const rowEvents = events.filter((e) => e.scope === `f${n.block}` || e.scope?.startsWith(`f${n.block}.`)).map((e) => e.handler)
  const text = JSON.stringify(n.nodes) + JSON.stringify(rowEvents)
  // As names, not inside others ($lastName) or after a dot (user.$first).
  // An alias (let s = $last) needs what it names.
  const has = (name: string) => n.aliases.some((a) => a.of === name) || new RegExp(`(?<![\\w$.])\\${name}(?![\\w$])`).test(text)
  const used = Object.keys(DERIVED).filter(has)
  return has('$count') || used.includes('$last') ? ['$count', ...used] : used
}
/** A row's or branch's place (the runtime passes it), and the context there: the island's own, and what islands holding it provide (#864). */
export const AT = '__cl_at, __cl_cx = __cl_cxAt(__cl_at, __cl_root, __cl_own)'
/**
 * A row's parameters: the item and `$index`, then (when used) the list, `$count` and the names derived from them as
 * default values, so every caller passes (item, index, list) and a plain Array.map works too.
 */
export function rowParams(n: Extract<IRNode, { kind: 'for' }>, cx = false, browser = false): string {
  const names = rowNames(n)
  const aliases = n.aliases.map((a) => `${a.name} = ${a.of}`) // let s = $index: defaults after what they name
  // The browser passes the row's place 4th (forBlock): kept out of $count's slot. With cx, its components render
  // with the context there (#864).
  const at = cx ? [AT] : browser && (names.length || aliases.length) ? ['__cl_at'] : []
  const head = [n.item, '$index', ...(at.length || names.length || aliases.length ? ['__cl_list'] : []), ...at]
  if (!names.length) return [...head, ...aliases].join(', ')
  return [...head, '$count = __cl_list.length', ...names.filter((x) => x !== '$count').map((x) => `${x} = ${DERIVED[x]}`), ...aliases].join(', ')
}
/** In a row's wiring: the derived names, from the row's $index and the list's $count signals. */
export function rowDerived(n: Extract<IRNode, { kind: 'for' }>, events: { handler: string; scope?: string }[] = []): string[] {
  return [
    ...rowNames(n, events).filter((x) => x !== '$count').map((x) => `const ${x} = __cl_derived(() => ${DERIVED[x]!.replace(/\$index/g, '$index.get()').replace(/\$count/g, '$count.get()')})`),
    ...n.aliases.map((a) => `const ${a.name} = ${a.of}`), // the same signal, by another name
  ]
}
