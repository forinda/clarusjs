// #1263: a numbered fill (one that takes data) compiled on its own, as a browser module: `render(data)` returns the
// fill's HTML for what its slot passes. An island's row template renders the rows it adds with it (the island's `f`
// attribute names the module). It holds the fill only: what it reads comes through the slot, from the components it
// renders, or from globals; the page's script and imports stay on the server.
import { emitServer } from './emit-server.ts'
import { ClarusError } from './errors.ts'
import { walk } from './html-expr.ts'
import type { ComponentIR, IRNode } from './ir.ts'
import { importNames } from './parse.ts'
import { referencesNames, scriptDeclarations } from './script.ts'

/** Every expression the nodes evaluate. */
function expressions(nodes: IRNode[]): string[] {
  return walk(nodes).flatMap((n): (string | null | undefined)[] => {
    switch (n.kind) {
      case 'hole': case 'connect': case 'use': case 'let': case 'await': return [n.expr]
      case 'attr': return 'expr' in n.value ? [n.value.expr] : n.value.parts.map((p) => (typeof p === 'string' ? null : p.expr))
      case 'component': return [...n.props.map((p) => p.expr), n.classExpr]
      case 'if': return n.branches.map((b) => b.cond)
      case 'for': return [n.list, n.track]
      case 'slot': return n.props.map((p) => p.expr)
      default: return []
    }
  }).filter((x): x is string => !!x)
}

export function emitFill(ir: ComponentIR, index: number, source: string): string {
  const owner = walk(ir.nodes).find((n): n is Extract<IRNode, { kind: 'component' }> => n.kind === 'component' && n.fills.some((f) => f.index === index))
  const fill = owner?.fills.find((f) => f.index === index)
  if (!owner || !fill?.params) throw new ClarusError(`no fill number ${index} that takes data in this file`, ir.file, source, 0)
  // Where to point: the fill's @slot('name', …), the index-th one that takes data
  const heads = [...source.matchAll(/@slot\(\s*(['"])[\w-]+\1\s*,/g)]
  const at = heads[index]?.index ?? 0
  // What the page declares: its script's and server script's names, its imports. Not in the browser module.
  const declared = new Set<string>([
    ...ir.inputs.map((i) => i.name),
    ...(ir.props ? [ir.props.name] : []),
    ...[ir.script ?? '', ir.server?.body ?? '', ...ir.scriptImports, ...(ir.server?.imports ?? [])].flatMap((code) => { try { return scriptDeclarations(code).map((d) => d.name) } catch { return [] } }),
    ...ir.dataImports.flatMap((d) => importNames(d.clause)),
  ])
  // The fill's own parameters shadow them
  for (const name of fill.params.match(/[A-Za-z_$][\w$]*/g) ?? []) declared.delete(name)
  for (const expr of expressions(fill.nodes)) {
    const name = [...declared].find((d) => referencesNames(expr, new Set([d])))
    if (name) throw new ClarusError(`this fill renders rows in the browser (an island's row template), where the page's '${name}' doesn't exist: pass it through the slot, <slot name="${fill.name}" [${name}]="…">, or render it outside the fill`, ir.file, source, at, 'CL0035')
  }
  const used = new Set(walk(fill.nodes).flatMap((n) => (n.kind === 'component' ? [n.name] : [])))
  const alone: ComponentIR = {
    ...ir,
    stateful: false,
    nodes: fill.nodes,
    inputs: [],
    props: undefined,
    rowSlots: undefined,
    extends: undefined,
    attrs: undefined,
    passedBound: undefined,
    imports: ir.imports.filter((i) => used.has(i.name)),
    script: undefined,
    scriptImports: [],
    effect: undefined,
    // what the slot passes, named as the fill names it: @slot('option', { option })
    server: { imports: [], body: `const ${fill.params} = __cl_props;\n`, awaits: false },
    dataImports: [],
    events: [],
    sends: false,
    contexts: [],
    slots: undefined,
  }
  return emitServer(alone, '', true)
}
