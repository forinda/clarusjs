// HTML attributes in their clarusjs binding forms, as extra HTML data for Volar's HTML service: `onclick` → `(click)`,
// any other `x` → `[x]`, and on form fields `[(value)]` / `[(checked)]`. The plain attributes stay HTML's own, with
// ARIA's values the HTML data lacks (ARIA 1.3's roles) for static aria-* and role.
import { ARIA, BOOLEAN_ATTRS, ENUMERATED, propertyOf, ROLES } from 'clarusjs/compiler'
import { getDefaultHTMLDataProvider, type IAttributeData, type IHTMLDataProvider, type IValueData, type MarkupContent } from 'vscode-html-languageservice'

const md = (value: string): MarkupContent => ({ kind: 'markdown', value })
const docOf = (d: IAttributeData['description']) => (d === undefined ? '' : typeof d === 'string' ? d : d.value)

// What true, false and null do to the attribute: attrValue()'s rule (runtime/attrs.ts), from its own sets.
function removal(name: string): string {
  const n = name.toLowerCase()
  if (ENUMERATED.has(n)) return `\`true\` writes "${n === 'translate' ? 'yes' : 'true'}", \`false\` writes "${n === 'translate' ? 'no' : 'false'}"; \`null\` or \`undefined\` removes it.`
  if (BOOLEAN_ATTRS.has(n)) return '`true` adds it; `false`, `0`, `null` or `undefined` removes it.'
  return `${n.startsWith('aria-') ? '`true` writes "true"; ' : ''}\`null\`, \`undefined\` or \`false\` removes it.`
}

// What `[name]` on `<tag>` sets: the compiler's propertyOf() decides a property; a field's value and checked set both.
function bindingDoc(tag: string, name: string, field: boolean): string {
  const prop = propertyOf(tag, name)
  if (prop?.only) return `Property binding: sets the \`${prop.name}\` property (it has no attribute: only the browser sets it, so the component needs a \`<script>\` with state), kept up to date.`
  if (prop?.custom) return `Property binding: an object or a function sets the \`${name}\` property; any other value sets the \`${name}\` attribute, kept up to date.`
  if (prop) return `Property binding: sets the \`${prop.name}\` property from an expression, kept up to date (the server writes the attribute).`
  if (field && (tag === 'textarea' || tag === 'select') && name === 'value') return `Binding: sets the field's value from an expression (${tag === 'select' ? 'the option it picks' : 'its text'}), kept up to date.`
  if (field && (name === 'value' || name === 'checked')) return `Attribute binding: sets the \`${name}\` attribute and ${name === 'checked' ? 'whether the field is checked' : "the field's current value"} from an expression, kept up to date. ${removal(name)}`
  return `Attribute binding: sets the \`${name}\` attribute from an expression, kept up to date. ${removal(name)}`
}

function bindingForms(attributes: IAttributeData[], tag: string, field: boolean): IAttributeData[] {
  return attributes.flatMap((a) => {
    const doc = docOf(a.description)
    const more = doc ? `\n\n${doc}` : ''
    if (/^on[a-z]/.test(a.name)) {
      const event = a.name.slice(2)
      return [{ name: `(${event})`, description: md(`Event binding: runs the statement on \`${event}\`, with the event as \`$event\`.${more}`) }]
    }
    const forms: IAttributeData[] = [{ name: `[${a.name}]`, description: md(`${bindingDoc(tag, a.name, field)}${more}`) }]
    if (field && (a.name === 'value' || a.name === 'checked')) {
      forms.push({ name: `[(${a.name})]`, description: md(`Two-way binding: shows \`${a.name}\` from a state path and writes the user's changes back to it.${more}`) })
    }
    return forms
  })
}

const literals = (type: string) => [...type.matchAll(/"([^"]+)"/g)].map((m) => m[1]!)

/** The binding forms of every HTML element's attributes (built per tag, once). */
export function bindingsProvider(): IHTMLDataProvider {
  const html = getDefaultHTMLDataProvider()
  const globals = html.provideAttributes('cl-no-such-element')
  const globalNames = new Set(globals.map((a) => a.name))
  const byTag = new Map<string, IAttributeData[]>()
  const forTag = (tag: string) => {
    if (!byTag.has(tag)) {
      const own = html.provideAttributes(tag).filter((a) => !globalNames.has(a.name))
      // textarea and select have a value property but no value attribute, so the HTML data doesn't list one; nor
      // does it list the properties with no attribute (indeterminate, srcObject).
      const extra = [
        ...((tag === 'textarea' || tag === 'select') && !own.some((a) => a.name === 'value') ? [{ name: 'value', description: 'The current value.' }] : []),
        ...['indeterminate', 'srcObject'].filter((n) => propertyOf(tag, n)?.only).map((name) => ({ name })),
      ]
      byTag.set(tag, bindingForms([...globals, ...own, ...extra], tag, tag === 'input' || tag === 'textarea' || tag === 'select'))
    }
    return byTag.get(tag)!
  }
  // ARIA's values for a static aria-* or role, less those the HTML data already offers (the service lists both).
  const values = (tag: string, attr: string): IValueData[] => {
    const name = attr.toLowerCase()
    const allowed = name === 'role' ? ROLES : name.startsWith('aria-') && Object.hasOwn(ARIA, name.slice(5)) ? literals(ARIA[name.slice(5)]!) : []
    const known = new Set(html.provideValues(tag, name).map((v) => v.name))
    return allowed.filter((v) => !known.has(v)).map((v) => ({ name: v }))
  }
  return { getId: () => 'clarusjs-bindings', isApplicable: () => true, provideTags: () => [], provideAttributes: (tag) => forTag(tag.toLowerCase()), provideValues: values }
}
