// Typed context keys: one name and one type shared by the components that provide a value and those that read it.

/**
 * A context's name, with its value's type (type checking only). Provide with it, `provide(tabs, { value })`, and read
 * with it, `const tabs = defContext(tabsKey)`; a value of another shape is a type error on either side.
 * @stability stable
 * @see https://clarusjs.com/guide/context
 */
export interface ContextKey<T> {
  readonly name: string
  /** Islands may read it: its value is written into the page. */
  readonly public?: true
  /** The value's type, for type checking (never set). */
  readonly __clContext?: T
}

/**
 * A context key islands may read, from `contextKey(name, { public: true })`: its value is written into the page.
 * Interfaces, not type aliases or intersections, so editors show both keys by name.
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#contextkey
 */
export interface PublicContextKey<T> extends ContextKey<T> {
  readonly public: true
}

/**
 * A typed context key, to export from a `.ts` module that the providing and the reading components both import.
 * `{ public: true }` lets islands read it: an island's context is written into the page (its HTML), so it's opt-in, on
 * the key, where the type is; a component without a script reads any context.
 * @example
 * ```ts
 * // src/context.ts
 * import { contextKey } from 'clarusjs/runtime'
 * export const tabsKey = contextKey<{ value: string }>('tabs')
 * export const themeKey = contextKey<'light' | 'dark'>('theme', { public: true }) // islands may read it
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#contextkey
 */
export function contextKey<T>(name: string, options: { public: true }): PublicContextKey<T>
export function contextKey<T>(name: string, options?: { public?: false }): ContextKey<T>
export function contextKey<T>(name: string, options?: { public?: boolean }): ContextKey<T> {
  return options?.public === true ? { name, public: true } : { name } // exactly true: a stray "false" isn't consent
}
