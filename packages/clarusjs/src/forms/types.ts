// Types of the forms engine (clarusjs/forms).

/**
 * A Standard Schema (https://standardschema.dev): Zod, Valibot, ArkType… Declared here, so there's no dependency.
 * @stability stable
 * @see https://clarusjs.com/reference/forms#standardschema
 */
export type StandardSchema<T = unknown> = {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    validate(value: unknown): StandardResult<T> | Promise<StandardResult<T>>
  }
}
// `| undefined` as the spec writes it, so a library's issues fit under exactOptionalPropertyTypes (#2189)
export type StandardIssue = { readonly message: string; readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined }
export type StandardResult<T> = { readonly value: T; readonly issues?: undefined } | { readonly issues: ReadonlyArray<StandardIssue> }

/**
 * The dotted paths of a form's values: `customer.email`, `lines.0.item` (any string for values typed `any`).
 * @stability stable
 * @see https://clarusjs.com/reference/forms#path
 */
export type Path<T> = 0 extends 1 & T ? string : PathOf<T, 6>
type Prev = [never, 0, 1, 2, 3, 4, 5]
type PathOf<T, D extends number> = [D] extends [never] ? never
  : T extends readonly (infer U)[] ? `${number}` | `${number}.${PathOf<U, Prev[D]>}`
  : T extends object ? { [K in keyof T & string]: K | `${K}.${PathOf<T[K], Prev[D]>}` }[keyof T & string]
  : never

// Out's default: no schema given (#1713 review), told apart from a schema whose output is unknown
declare const __cl_noSchema: unique symbol
/** @internal */
export type NoSchema = typeof __cl_noSchema

/**
 * `form()`'s options: a schema, when errors show, messages, and the submit callback.
 * @stability stable
 * @see https://clarusjs.com/reference/forms#form
 */
export type FormOptions<T, Out = NoSchema, Y extends boolean = false> = FormBase<T, Out> & {
  /**
   * Typed values (#1012): an empty field reaches the schema and `submit` as `undefined`, not `''` (the state keeps
   * `''`). Number and range fields already write numbers, `[(checked)]` booleans, and date fields ISO strings
   * (`'2026-12-19'`), so a schema can be written for the real types (`z.number().optional()`). `submit` then gets
   * `Typed<T>`.
   */
  typed?: Y
  /**
   * Called once everything is valid, with the values as typed and `parsed`, the schema's output for them (trimmed,
   * coerced, defaulted; the values themselves without a schema). May return server errors by path. One that throws or
   * rejects is reported and shows `messages.submit` (or "The form couldn't be sent. Try again.") as a form-level error.
   */
  // parsed: the schema's output with a schema (Out inferred from it, unknown included), else the values as sent
  submit?: Submit<Y extends true ? NoInfer<Typed<T>> : T, NoInfer<[Out] extends [NoSchema] ? (Y extends true ? Typed<T> : T) : Out>>
}

/**
 * What `typed: true` sends for values typed `T` (#1012): an empty field is `undefined`, so a string may be `undefined`
 * and `number | ''` is `number | undefined`; nested fields and rows likewise. Dates, files, booleans and numbers stay.
 * @stability stable
 * @see https://clarusjs.com/reference/forms#form
 */
export type Typed<T> = T extends '' ? undefined : T extends string ? T | undefined : T extends Date | Blob ? T : T extends readonly (infer U)[] ? Typed<U>[] : T extends object ? { [K in keyof T]: Typed<T[K]> } : T

/** The submit callback, with the values sent and the schema's output for them (the values themselves without one). */
type Submit<V, P> = (values: V, parsed: P) => void | { errors?: Record<string, string> } | Promise<void | { errors?: Record<string, string> }>

type FormBase<T, Out> = {
  /** Validates the whole object; its issues land on their fields by path. Sync or async. Its output goes to `submit`. */
  schema?: StandardSchema<[Out] extends [NoSchema] ? unknown : Out>
  /** When a field's error appears: after it's been left once ('blur', the default), on input, or on submit. */
  show?: 'blur' | 'input' | 'submit'
  /**
   * Remote checks by step id, such as "is this username taken?": run when next() leaves that step (once its own checks
   * pass) and once per step on submit, never per keystroke. Return errors by path (they land like the server's); a
   * newer move aborts it through `signal`. One that throws keeps the visitor on the step, with `messages.step` (or "This
   * step couldn't be checked. Try again.") as a form-level error.
   */
  steps?: Record<string, (values: T, context: { signal: AbortSignal }) => StepErrors | Promise<StepErrors>>
  /**
   * Values computed from the others (#1011), by path: `{ total: (v) => v.qty * v.price }`. Each is put in what the
   * schema checks and `submit` gets (the state isn't written, so `dirty` and `changed()` ignore it), and its error
   * shows in a `[data-cl-message="total"]` element. A native post doesn't send it: give it a hidden input.
   */
  computed?: Record<string, (values: T) => unknown>
  /** Messages for native constraints, by path (`'customer.email'`) or by constraint (`valueMissing`, `typeMismatch`…). */
  messages?: Record<string, string>
  /**
   * Rules a field's value keeps, by path (#1107): `[message, test]` pairs, such as `['One number', (v) => /\d/.test(v)]`.
   * The first one it fails is its error (after its native constraint's); `checklist(path)` lists them all, met or not.
   */
  rules?: Record<string, ReadonlyArray<readonly [message: string, test: (value: any, values: T) => boolean]>>
}

/**
 * A field's rule and whether its value keeps it now, as `checklist(path)` lists them.
 * @stability stable
 * @see https://clarusjs.com/reference/forms#check
 */
export type Check = { message: string; met: boolean }

/** What a step check returns: errors by path, or nothing when the step is fine. */
export type StepErrors = Record<string, string> | void | undefined

/**
 * An error being shown, for a summary: its path, message, its message element's id, and its step.
 * @stability stable
 * @see https://clarusjs.com/reference/forms#formerror
 */
export type FormError<T = any> = { path: Path<T>; message: string; id: string; step: string | null }

/**
 * A form's engine, as `form()` returns it: errors, touched and changed fields, steps, and submit.
 * @stability stable
 * @see https://clarusjs.com/reference/forms#form
 */
export type Form<T> = {
  /** The message shown for a field now: '' when there is none, or it isn't shown yet. */
  error(path: Path<T>): string
  /** Every message shown for a field now: the schema's issues for it, else its one error; [] when none is shown. */
  issues(path: Path<T>): string[]
  /** Every rule of a field (`options.rules`), each met or not, live as its value changes, shown or not: a requirements list. */
  checklist(path: Path<T>): Check[]
  /** Every error being shown, in document order. */
  readonly errors: FormError<T>[]
  /** Left at least once. */
  touched(path: Path<T>): boolean
  /** Differs from the starting value. */
  changed(path: Path<T>): boolean
  /** Any value differs from the start (compared by value: typed into and back is clean). For "unsaved changes". */
  readonly dirty: boolean
  /**
   * Whether this field's error shows now, by the form's `show` rule (or after a step check or a submit): for a field
   * that shows its own error, such as a component's.
   */
  shown(path: Path<T>): boolean
  /** No errors at all (shown or not). */
  readonly valid: boolean
  /** An async schema check, or a step check (options.steps), is running. */
  readonly pending: boolean
  /** Server errors by path (they show until that field's value changes). */
  setErrors(errors: Record<string, string>): void
  /** Focus a field (the checked radio of a group, else the first). */
  focus(path: Path<T>): void
  /**
   * Back to the starting values, with touched and errors cleared. With `values` (a record loaded after the form was
   * made, or saved), those become the values and the new starting point.
   */
  reset(values?: T): void
  /** Multi-step forms: the current step's id. */
  readonly step: string
  /** Every step, in document order: current, done (left with next() and now without errors), errors shown in it. */
  readonly steps: { id: string; current: boolean; done: boolean; errors: number }[]
  /** Check the current step; with errors, stay and focus the first (false); else go to the next step (true). */
  next(): Promise<boolean>
  /** The previous step, without checks. */
  back(): void
  /** Go to a step by id. */
  go(id: string): void
  /** A submit is running: its checks, then the submit callback. */
  readonly submitting: boolean
  /**
   * A submit was tried (valid or not), since the form was made or last `reset()`: for "fix the errors above" after the
   * first attempt.
   * @since 0.37.0
   * @stability stable
   */
  readonly submitted: boolean
  /**
   * Check everything; with errors, go to the first (its step, its field) and resolve false. Else call `submit` with
   * the values: server errors it returns land the same way (false); otherwise true. A connected <form> runs this on
   * submit. One at a time.
   */
  submit(): Promise<boolean>
}
