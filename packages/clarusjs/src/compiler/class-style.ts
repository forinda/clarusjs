// class forms (#403): [class.name]="cond" toggles a class, and a bound [class] may be an object or an array. On an
// element that uses them, every class source (class="…", class="… {{ }}", [class], the toggles) folds into one bound
// class, __cl_classValue([...]) in the order written, toggles last: the existing attribute path then escapes it, merges
// the scope class (markRoots, which runs after) and updates it in islands. An element with only class="…", or only a
// bound [class] (attrValue normalizes an object or an array there), is untouched.
import { awaitLists, ifBranches, type Attr, type TemplateNode } from './parse.ts'
import { styleValue } from '../runtime/attrs.ts'

/** A [...]="attrs" spread's expression (#405), if the element has one. */
const spreadOf = (node: Extract<TemplateNode, { type: 'element' }>): string | undefined => (node.attrs.find((a) => a.kind === 'prop' && a.name === '...') as { expr: string } | undefined)?.expr

/** A class or style source: written or bound, never an event that happens to be named (class) or (style). */
const isSource = (a: Attr, name: string): boolean => a.name === name && a.kind !== 'event'

/** Drops false parts from a class's joined parts (#831): null and undefined already join as ''. */
export const DROP_FALSE = '.filter((__cl_v) => __cl_v !== false)'

/** The expression a class source contributes: a string, the bound value, or a toggle as { name: cond }. */
function part(a: Attr): string {
  if (a.kind === 'static') return JSON.stringify(a.value === true ? '' : a.value)
  // Joined as attribute interpolation is: null, undefined and (a class's) false are empty, numbers are text.
  if (a.kind === 'interp') return `[${a.parts.map((p) => (typeof p === 'string' ? JSON.stringify(p) : `(${p.expr})`)).join(', ')}]${a.name === 'class' ? DROP_FALSE : ''}.join('')`
  return `(${(a as { expr: string }).expr})`
}

/**
 * The style a parent passes, on a root with [style.x] (#825, fallThrough in index.ts): folded like a written style.
 * It renders on the server only; an island sets just its own properties, so the passed ones stay in its HTML.
 */
export const PASSED_STYLE = '__cl_attrs.style'

/**
 * The same for style (#404): [style.prop]="v" ({ prop: v }) and a bound [style] (an object) with style="…" fold into
 * __cl_styleValue([...]). A lone bound [style] stays as it is (attrValue normalizes an object there).
 * With only [style.x] and a written style (#831), `own` lists each CSS name and value: an island sets those alone.
 */
function foldStyle(node: Extract<TemplateNode, { type: 'element' }>): void {
  const props = node.attrs.filter((a) => a.kind === 'prop' && a.name.startsWith('style.'))
  const sources = node.attrs.filter((a) => isSource(a, 'style'))
  // The attributes passed to a component (#463): their style is merged by fallThrough (index.ts), not here.
  const spread = spreadOf(node) === '__cl_attrs' ? undefined : spreadOf(node)
  if (!spread && !props.length && !(sources.length > 1 && sources.some((a) => a.kind === 'prop'))) return
  // A passed style leaves out the properties the root binds, which are its own even when null (as attach removes them)
  const names = JSON.stringify(props.map((p) => styleValue({ [p.name.slice(6)]: 1 }).split(':')[0]!.toLowerCase()))
  const src = (a: Attr) => (a.kind === 'prop' && a.expr === PASSED_STYLE ? `__cl_styleWithout(${PASSED_STYLE}, ${names})` : part(a))
  const exprs = [...(spread ? [`((${spread}) || {}).style`] : []), ...sources.map(src), ...props.map((p) => `{ ${JSON.stringify(p.name.slice(6))}: (${(p as { expr: string }).expr}) }`)]
  const start = (sources[0] ?? props[0] ?? node.attrs.find((a) => a.name === '...'))!.start
  const own = !spread && props.length && sources.every((a) => a.kind === 'static' || (a.kind === 'prop' && a.expr === PASSED_STYLE)) ? props.map((p): [string, string] => [styleValue({ [p.name.slice(6)]: 1 }).split(':')[0]!, (p as { expr: string }).expr]) : undefined
  node.attrs = [...node.attrs.filter((a) => !isSource(a, 'style') && !props.includes(a)), { kind: 'prop', name: 'style', expr: `__cl_styleValue([${exprs.join(', ')}])`, start, ...(own ? { own } : {}) }]
}

/**
 * #825 P1: on a component tag every class form (class="… {{ }}", [class], [class.x]) folds into one bound class, and
 * [style.x] with the other style sources into one bound style: the one string each the child already takes. A static
 * class="…" alone stays as written (merged at build time); so does a lone style="…" or [style].
 */
function foldComponent(node: Extract<TemplateNode, { type: 'element' }>): void {
  const toggles = node.attrs.filter((a) => a.kind === 'prop' && a.name.startsWith('class.'))
  const classes = node.attrs.filter((a) => isSource(a, 'class'))
  if (toggles.length || classes.some((a) => a.kind !== 'static')) {
    const exprs = [...classes.map(part), ...toggles.map((t) => `{ ${JSON.stringify(t.name.slice(6))}: (${(t as { expr: string }).expr}) }`)]
    const start = (classes[0] ?? toggles[0])!.start
    node.attrs = [...node.attrs.filter((a) => !isSource(a, 'class') && !toggles.includes(a)), { kind: 'prop', name: 'class', expr: `__cl_classValue([${exprs.join(', ')}])`, start }]
  }
  const props = node.attrs.filter((a) => a.kind === 'prop' && a.name.startsWith('style.'))
  const styles = node.attrs.filter((a) => isSource(a, 'style'))
  if (props.length || styles.length > 1) {
    const exprs = [...styles.map(part), ...props.map((p) => `{ ${JSON.stringify(p.name.slice(6))}: (${(p as { expr: string }).expr}) }`)]
    const start = (styles[0] ?? props[0])!.start
    node.attrs = [...node.attrs.filter((a) => !isSource(a, 'style') && !props.includes(a)), { kind: 'prop', name: 'style', expr: `__cl_styleValue([${exprs.join(', ')}])`, start }]
  }
}

export function foldClass(nodes: TemplateNode[], components: Set<string>): void {
  for (const node of nodes) {
    if (node.type === 'element') {
      if (components.has(node.tag)) foldComponent(node)
      if (!components.has(node.tag)) foldStyle(node)
      if (!components.has(node.tag)) {
        const toggles = node.attrs.filter((a) => a.kind === 'prop' && a.name.startsWith('class.'))
        const sources = node.attrs.filter((a) => isSource(a, 'class'))
        // A lone bound [class] stays as it is (attrValue takes an object or an array): readable output.
        const mixed = sources.length > 1 && sources.some((a) => a.kind === 'prop')
        // A spread's class comes first (#405), merged like the others.
        // The attributes passed to a component (#463) never hold a class (it comes as __cl_class): no fold for them.
        const spread = spreadOf(node) === '__cl_attrs' ? undefined : spreadOf(node)
        if (toggles.length || mixed || spread) {
          const exprs = [...(spread ? [`((${spread}) || {}).class`] : []), ...sources.map(part), ...toggles.map((t) => `{ ${JSON.stringify(t.name.slice(6))}: (${(t as { expr: string }).expr}) }`)]
          const start = (sources[0] ?? toggles[0] ?? node.attrs.find((a) => a.name === '...'))!.start
          node.attrs = [...node.attrs.filter((a) => !isSource(a, 'class') && !toggles.includes(a)), { kind: 'prop', name: 'class', expr: `__cl_classValue([${exprs.join(', ')}])`, start }]
        }
      }
      foldClass(node.children, components)
    } else if (node.type === 'if') for (const b of ifBranches(node)) foldClass(b.children, components)
    else if (node.type === 'for') {
      foldClass(node.children, components)
      if (node.empty) foldClass(node.empty, components)
    } else if (node.type === 'fill') foldClass(node.children, components)
    else if (node.type === 'await') for (const kids of awaitLists(node)) foldClass(kids, components)
  }
}
