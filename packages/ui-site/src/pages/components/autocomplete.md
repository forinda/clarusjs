---
title: "Autocomplete"
group: "Form"
order: 24
description: "A text field with suggestions: what's typed is the value, and matching suggestions are a key or a click away."
---

# Autocomplete

<p class="td-lead">A text field with suggestions: what's typed is the value, and matching suggestions are a key or a click away.</p>

<div class="demo-frame"><autocomplete-demo /></div>

## When to use

<when-to-use name="autocomplete" />

## Usage

The part comes from `@clarusjs/ui-primitives`; the look is `autocomplete.css`, imported once. What's typed is the value: unlike the [combobox](/components/combobox), which makes you pick one of its options, an autocomplete takes any text and only suggests. The suggestions that contain what's typed are listed below; ↓ and ↑ move through them, Enter or a click takes one, Escape closes the list, and Tab leaves with the text as it is.

- **`[inline]`** also completes in place: the first suggestion that starts with what's typed fills in, the rest selected, so typing on replaces it (`aria-autocomplete="both"`).
- **From a server:** fetch suggestions when `value` changes, and pass the new list to `[suggestions]`.
- It's the WAI-ARIA combobox with list autocomplete: the input says which suggestion is highlighted (`aria-activedescendant`), and the list is labelled by the field's label.

<<< ../../registry/autocomplete-demo.tscl

## Examples

### Search box

The page titles are suggestions, but any text searches: sending the form lists the pages that match what was typed, or says none do.

<div class="demo-frame"><autocomplete-search-demo /></div>

<<< ../../registry/autocomplete-search-demo.tscl

### Delivery city

`[inline]` completes a city shipped to in place, and the delivery time follows it. A city not listed is still taken, with a note that the date comes by email.

<div class="demo-frame"><autocomplete-address-demo /></div>

<<< ../../registry/autocomplete-address-demo.tscl

## API

<component-api name="autocomplete" />

## Keyboard

<key-table name="autocomplete" />

## Source

Copy it into `src/components/ui/` as `autocomplete.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `autocomplete.tw.css`, imported where Tailwind runs.

<source-flavor name="autocomplete">

<<< ../../registry/autocomplete.css

<<< ../../registry/autocomplete.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `autocomplete`, `label`, `control`, `listbox` and `option`, and the field and combobox rules it shares: `field`, `select`, `description`, `error`, `combobox`, `status`, `option-description`, `combobox-chevron`. The root has `data-state="open"` while suggestions show (`"closed"` otherwise); the highlighted one has `data-highlighted`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="autocomplete" />
