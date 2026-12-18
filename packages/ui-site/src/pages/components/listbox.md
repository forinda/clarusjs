---
title: "Listbox"
group: "Form"
order: 24
description: "A list to pick one or several from, in groups, filtered by a search field that keeps focus while the keys move."
---

# Listbox

<p class="td-lead">A list to pick one or several from, in groups, filtered by a search field that keeps focus while the keys move.</p>

<listboxDemo />

## Usage

The part, `listbox.tscl`, comes from `@clarusjs/ui-primitives`; the look is `listbox.css`, imported once. It's the list a [combobox](/components/combobox) opens, on its own in the page: a command palette, a filterable list in a panel, one side of a transfer list. Each option is `{ value, label }`, with an optional `description` (a second line, matched by the search too), `disabled` (shown, skipped by the keys, never picked) and `group` (options in a row with the same group sit under its label).

Bind the pick with `[(value)]`, or the picks with `[(values)]` and `multiple`. `(select)` comes first with `{ value, selected }`; `$info.cancel()` keeps it from happening. Focus stays on one element while `aria-activedescendant` names the option the keys are on: the list itself, one Tab stop, or, with `input` set to the id of an input of yours, that input, so typing goes into it. Bind that input's text to `[query]` to filter the options as it's typed; `empty` is what the list says when nothing matches.

<<< ../../registry/listbox-demo.tscl

## Examples

### Your own rows

Compose mode: leave out `options` and write the rows yourself, any markup (avatars, icons, your components), each marked `data-part="option"` with `data-value`; `data-disabled`, `data-label` (the text typeahead and filtering use) and a `data-part="option-description"` are optional, and rows can sit in `data-part="listbox-group"` wrappers with a `data-part="listbox-group-label"`. The listbox wires them where they are (ids, role, ARIA, keys, picks, hidden while `query` filters them out) and never re-renders them, so what's inside keeps its state and focus. The `empty` slot shows its content while nothing matches. (Rows go in the listbox's own slot until islands take row templates, forinda/clarusjs#1263.)

<listboxComposeDemo />

<<< ../../registry/listbox-compose-demo.tscl

## Keyboard

| Key | Does |
|---|---|
| ↑ / ↓ | the previous or next option, past disabled ones |
| Home / End | the first or last option |
| Enter | picks the option (in a multiple list, picks or unpicks it) |
| Space | the same, when the list has focus |
| a letter | the next option starting with what's typed, when the list has focus |

## API

<componentApi name="listbox" />

## Source

Copy it into `src/components/ui/` as `listbox.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `listbox.tw.css`, imported where Tailwind runs.

<sourceFlavor name="listbox">

<<< ../../registry/listbox.css

<<< ../../registry/listbox.tw.css

</sourceFlavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `listbox-root`, `listbox`, `listbox-group`, `listbox-group-label`, `option`, `option-description`, `status` and `listbox-empty` (the `empty` slot's box, shown while nothing matches), and the field and combobox rules it shares: `field`, `select`, `label`, `control`, `description`, `error`, `combobox`, `input`, `chip`, `combobox-chevron`. The option the keys are on has `data-highlighted`, a picked one `aria-selected="true"`, one that can't be picked `data-disabled`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="listbox" />
