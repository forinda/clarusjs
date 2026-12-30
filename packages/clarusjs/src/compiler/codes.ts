// Stable error codes (#2076): one per rule an error enforces, not one per place it's thrown. Each has an explanation in
// errors/<code>.md (what happened, why, a wrong and a right example), shipped in the package for `clarusjs explain` and
// rendered on the docs site at /errors/<code>.
//
// A code is contract once published: never reused or renamed, only deprecated (its page then says what replaced it).
// New codes take the next number, whatever their area; `area` groups them for reading. Titles are short, and say the
// rule, not the mistake.

export const CODES = {
  CL0001: { area: 'parse', title: 'Unknown or malformed directive' },
  CL0002: { area: 'parse', title: 'A name declared twice' },
  CL0003: { area: 'parse', title: 'One per component' },
  CL0004: { area: 'parse', title: 'A script is JavaScript or TypeScript' },
  CL0005: { area: 'parse', title: 'Lazy component imports' },
  CL0006: { area: 'parse', title: 'An @import without a name is a stylesheet' },
  CL0007: { area: 'parse', title: 'A bracket left open in a directive' },
  CL0008: { area: 'parse', title: "A prop whose name can't be a variable" },
  CL0009: { area: 'parse', title: 'Attribute syntax' },
  CL0010: { area: 'parse', title: 'A binding needs a value' },
  CL0011: { area: 'parse', title: "A block's ( … ) and { … }" },
  CL0012: { area: 'parse', title: "An @await's @then and @catch" },
  CL0013: { area: 'parse', title: '@transition wraps one block' },
  CL0014: { area: 'parse', title: "The @for's item of list" },
  CL0015: { area: 'parse', title: "The @for's let aliases" },
  CL0016: { area: 'parse', title: "The @for's track clause" },
  CL0017: { area: 'parse', title: 'A branch follows its block' },
  CL0018: { area: 'parse', title: "A @slot fill's name" },
  CL0019: { area: 'parse', title: "Something isn't closed" },
  CL0020: { area: 'parse', title: 'A closing tag that closes nothing' },
  CL0021: { area: 'parse', title: 'Scripts that take static attributes only' },
  CL0022: { area: 'parse', title: 'JSON-LD is static JSON or one hole' },
  CL0023: { area: 'parse', title: 'A component script is at the top level' },
  CL0024: { area: 'parse', title: "No holes in a component's style block" },
  CL0025: { area: 'parse', title: 'verbatim is a bare attribute of an HTML element' },
  CL0026: { area: 'parse', title: 'Names starting with __cl_ are reserved' },
  CL0027: { area: 'parse', title: 'An input named $attrs' },
} as const satisfies Record<string, { area: 'parse'; title: string }>

/** A code clarusjs gives an error: `CL` and four digits. */
export type Code = keyof typeof CODES
