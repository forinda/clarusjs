// clarusjs/testing (#893 P2): a component's server HTML in the document, its islands attached by the page's own loader
// (nested islands, [(x)] and events between them wired as on a page), and what it sends its parent recorded. Tests
// only, in a DOM environment (happy-dom or jsdom): no browser bundle imports it, and it adds no dependency.
import { attachAll } from './runtime/loader.ts'

/** A component's server side, as `import * as x from './x.tscl?render'` gives it in a DOM-environment test. */
type Renderable = { render(props?: object, slots?: object, options?: object): string | Promise<string> }

/**
 * `render()`'s options.
 * @stability experimental
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export type RenderOptions = {
  /** The component's props. */
  props?: object
  /** Slot names to HTML (`default` for `<slot />`), or to a function of the row's data for a slot in a `@for`. */
  slots?: { [name: string]: string | ((data: any) => string) }
  /** What the tag would add to the component's root: `{ class: 'wide' }`. */
  options?: { class?: string }
  /** Attach the islands (default `true`): `false` leaves the server HTML as it is, as before the browser runs it. */
  attach?: boolean
}

/**
 * A component rendered by `render()`.
 * @stability experimental
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export type Rendered = {
  /** The element holding the server HTML, in `document.body`: query it as the visitor would see it. */
  container: HTMLElement
  /** The component's own island (`<cl-island>`), or `null` for a component with no browser code. */
  island: Element | null
  /** The values the islands sent with `emit()`, by event name, oldest first: `{ rate: [3, 1] }`. */
  emitted(): Record<string, unknown[]>
  /** The values the islands wrote to their models (`defModel()`), by model name, oldest first: `{ value: [3, 1] }`. */
  models(): Record<string, unknown[]>
  /** Render the component with new props and give them to its island, state kept, as a parent re-rendering it would. */
  rerender(props: object): Promise<void>
  /** Remove the HTML and stop its islands: their effects and listeners are released. */
  unmount(): void
}

const mounted = new Set<() => void>()

/**
 * Renders a component as a page would: its server HTML goes in the document, and the page's island loader attaches
 * every island in it, nested ones included, right away (whatever their `attach` mode). Import the component's server
 * side, `x.tscl?render`.
 * @example
 * ```ts
 * // @vitest-environment happy-dom
 * import { afterEach, expect, test } from 'vitest'
 * import { render, cleanup } from 'clarusjs/testing'
 * import * as counter from './counter.tscl?render'
 * afterEach(cleanup)
 *
 * test('counts', async () => {
 *   const { container } = await render(counter, { props: { start: 2 } })
 *   container.querySelector('button')!.click()
 *   expect(container.textContent).toContain('Clicked 3 times')
 * })
 * ```
 * @stability experimental
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export async function render(component: Renderable, { props = {}, slots, options, attach = true }: RenderOptions = {}): Promise<Rendered> {
  const container = document.createElement('div')
  container.innerHTML = await component.render(props, slots, options)
  document.body.append(container)
  // What the islands send their parent bubbles up to here: recorded by name, before anything attaches
  const sent: Record<'cl:event' | 'cl:model', Record<string, unknown[]>> = { 'cl:event': {}, 'cl:model': {} }
  for (const type of ['cl:event', 'cl:model'] as const) {
    container.addEventListener(type, (e) => {
      const { name, value } = (e as CustomEvent<{ name: string; value: unknown }>).detail
      ;(sent[type][name] ??= []).push(value)
    })
  }
  // Each island module by its src, as the page loads it: in Vitest, a root-relative URL resolves from the project
  // ponytail: every island attaches at once; simulating attach="interaction" (attach on the first click) needs the loader's schedule() made public here
  if (attach) for (const el of container.querySelectorAll('cl-island[a]')) el.removeAttribute('a')
  if (attach) await attachAll(container, (src) => import(/* @vite-ignore */ src))
  const island = container.querySelector('cl-island')
  const unmount = () => {
    mounted.delete(unmount)
    container.remove()
    // The loader's sweep: islands no longer in the document stop (it runs before anything else in attachAll)
    void attachAll(document.createDocumentFragment())
  }
  mounted.add(unmount)
  return {
    container,
    island,
    emitted: () => structuredClone(sent['cl:event']),
    models: () => structuredClone(sent['cl:model']),
    async rerender(next) {
      const fresh = document.createElement('div')
      fresh.innerHTML = await component.render(next, slots, options)
      const update = (globalThis as { __clUpdate?: (el: Element, next: Element) => boolean }).__clUpdate
      const to = fresh.querySelector('cl-island')
      if (island && to) update?.(island, to)
    },
    unmount,
  }
}

/**
 * Unmounts everything `render()` mounted: call it after each test (`afterEach(cleanup)`), so tests don't leak into
 * each other.
 * @example
 * ```ts
 * import { afterEach } from 'vitest'
 * import { cleanup } from 'clarusjs/testing'
 * afterEach(cleanup)
 * ```
 * @stability experimental
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export function cleanup(): void {
  for (const unmount of [...mounted]) unmount()
}

/**
 * HTML without what clarusjs adds for the browser: hole and block markers, `<cl-island>` wrappers, `data-cl-*`
 * attributes and `cl-c-` scope classes. For snapshots that only change when the markup a visitor sees does.
 * @example
 * ```ts
 * import { expect } from 'vitest'
 * import { render, strip } from 'clarusjs/testing'
 * import * as counter from './counter.tscl?render'
 * const { container } = await render(counter, { props: { start: 4 }, attach: false })
 * expect(strip(container.innerHTML)).toBe('<button class="counter">Clicked 4 times</button>')
 * ```
 * @stability experimental
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export function strip(html: string): string {
  return html
    .replace(/<!--[[\]][^>]*?-->/g, '')
    .replace(/<\/?cl-island\b[^>]*>/g, '')
    .replace(/ data-cl-[\w-]+(?:="[^"]*")?/g, '')
    .replace(/(\sclass="[^"]*)/g, (attr) => attr.replace(/\s*\bcl-c-[\w-]+/g, '').replace(/class="\s+/, 'class="'))
    .replace(/ class=""/g, '')
}
