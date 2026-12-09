# UI principles

What a clarusjs interface should get right: the docs site, ui.clarusjs.com, the docs theme, and every component in `@clarusjs/ui` and `@clarusjs/ui-primitives`. Agents and reviewers read this before changing or auditing UI. The last section is the checklist they audit against.

Sources: Figma's [UI design principles](https://www.figma.com/resource-library/ui-design-principles/), [Laws of UX](https://lawsofux.com/), Nielsen's ten usability heuristics, and [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (level AA is the floor here).

## 1. Hierarchy, layout and geometry

- **Hierarchy.** Each screen has one most important thing, and size, weight, contrast and position say which. What the reader cares about most comes first, without scrolling. Use one primary action per view.
- **Proximity and common region.** Related things sit together; unrelated things are spaced apart or bounded separately. Space between groups is clearly larger than space within them. Keep a destructive control away from routine ones (quit is not next to play).
- **Similarity and uniform connectedness.** Things that look alike are read as alike. Don't style a non-link like a link, or two different actions identically.
- **Alignment.** Elements share edges on a grid. Padding and gaps come from one scale, so no corner is cramped while another is empty.
- **Spacing scale.** Multiples of `--ui-space` (4 px). Don't use one-off values like 13 px.
- **Type scale.** A few sizes on a steady ratio. Body text is at least 16 px on the docs site; dense UI text (`--ui-font-size`) is at least 14 px. Body line-height is 1.4 to 1.6, and lines are 45 to 75 characters (`max-width` in `ch`).
- **Radius.** Corners come from `--ui-radius`. A nested rounded box's outer radius is its inner radius plus the padding between them, so the curves stay concentric.
- **Optical balance.** Icons align to the text's x-height or cap height, not its box. An icon-only button is square.
- **Responsive.** Design for the smallest screen first: content reflows at 320 CSS px with no horizontal scrolling (WCAG 1.4.10), except code and data tables, which scroll inside their own box. Check 375 px and 1280 px at least.
- **Progressive disclosure.** Show what most people need, and put the rest one step away (a disclosure, a later step, a details page). A multi-step flow says where you are and how many steps remain.

## 2. Color

- **Tokens, not literals.** Components use `--ui-*` (or the theme's) tokens: background, foreground, muted, border, accent and its foreground, plus status colors. A literal color in a component is a bug.
- **Semantic roles.** A token names a role (`--ui-accent`), not a hue (`--teal`). Dark mode redefines the roles. It is not an inversion: check each pair again in dark.
- **Contrast (WCAG 2.2 AA):**
  - Text: 4.5:1 against its background.
  - Large text (24 px, or 18.66 px bold): 3:1.
  - Non-text parts that carry meaning (control borders, focus rings, icons that are the only label, chart lines): 3:1 against adjacent colors (1.4.11).
  - Placeholder and disabled-looking text that the reader still needs: 4.5:1.

  Check hover, focus, selected and error states too, in light and dark.
- **Never color alone** (1.4.1). Errors also have an icon or text, links in prose are underlined, and chart series differ by shape or label as well.
- **Proportion.** Roughly 60% dominant (surfaces), 30% secondary (cards, navigation) and 10% accent (actions and what must be noticed). If everything is accented, nothing is.
- **Contrast for emphasis.** The strongest contrast goes to the most important or most dangerous element. A destructive action is visibly different from the safe one.
- **Perceptual color.** Build scales in a perceptual space (OKLCH), so steps look even and hue shifts don't change lightness.
- **Forced colors.** In Windows High Contrast (`@media (forced-colors: active)`), focus rings, borders and selected states must stay visible. Use `CanvasText`, `Highlight` and borders, not backgrounds alone.

## 3. Motion and animation

- **Purpose.** Animation explains a change: where something came from or went, what is now selected, what is loading. It never decorates, and it never blocks input.
- **Duration.** About 100 to 200 ms for small state changes (hover, press, toggle), and 200 to 400 ms for things that enter, leave or move across the screen. Never longer than needed.
- **Easing.** Ease-out for entering, ease-in for leaving, ease-in-out for moving. Avoid linear except for progress and spinners.
- **Cheap properties.** Animate `transform` and `opacity`. Animating layout (width, height, top) janks large lists, and FLIP is the pattern for reorders.
- **Reduced motion.** Under `prefers-reduced-motion: reduce`, replace movement with a fade or an instant change. An indeterminate indicator stays visible but still. Nothing flashes more than three times a second (2.3.1).
- **Feedback speed.** Respond within 100 ms, and show progress for anything over about 400 ms (the Doherty threshold), with a skeleton or spinner. Don't make people wait on an animation to continue.
- **Interruptible.** A new action cancels or reverses a running transition, and the user never waits for one to finish. `exit()` must always resolve.

## 4. Accessibility and inclusivity (WCAG 2.2 AA)

- **Native first.** Use `<button>`, `<a href>`, `<input>`, `<dialog>`, `<details>` and `<select>` before ARIA. ARIA only adds what HTML can't say, and a role brings its keyboard contract with it.
- **Names.** Every control has an accessible name. An icon-only button has `aria-label` or visually hidden text. A field has a `<label>`, not just a placeholder. Images have alt text, or `alt=""` when decorative.
- **Keyboard.**
  - Everything works with a keyboard: Tab order follows reading order, and there are no traps.
  - Composite widgets (menus, tabs, listboxes, grids) use roving focus with arrow keys.
  - Escape dismisses; Enter and Space activate.
- **Focus.**
  - Focus is always visible (2.4.7). It's at least a 2 px ring with 3:1 contrast, and nothing sticky covers it (2.4.11). Use `:focus-visible`.
  - When a dialog closes, focus returns to what opened it.
  - A modal is inert outside and contains focus.
- **Targets.** At least 24 × 24 CSS px, or spaced so a 24 px circle doesn't overlap another target (2.5.8). Aim for 44 px on touch-first screens.
- **Pointer.** Don't require dragging (2.5.7), and give drag-and-drop a click or keyboard path. Hover-only content is also reachable by focus, dismissible and hoverable (1.4.13).
- **Status and errors.** Announce status messages without moving focus (`role="status"`, `aria-live`, 4.1.3). Errors are tied to their field (`aria-invalid`, `aria-describedby`), and a summary links to the fields.
- **Text.** Readable at 200% zoom, and with increased letter and line spacing (1.4.12). Use relative units for type.
- **Language and direction.** `lang` is on `<html>` and on passages in other languages. Layouts use logical properties (`margin-inline-start`), so right-to-left works.
- **Consistent help and no re-entry.** Help is in the same place on every page (3.2.6), and nothing asks twice for what the user already entered in a flow (3.3.7). Logging in needs no memory test or puzzle (3.3.8).

## 5. User control and freedom

- **Clear exits.** Every overlay, step and mode has a visible way out (close, cancel, back), and Escape works. Back in the browser does what people expect: it doesn't leave a flow when it should go one step back, and it doesn't lose scroll position.
- **Undo over confirm.** Prefer doing the action and offering undo (a toast with Undo). Confirm only what can't be undone, and say what will be lost.
- **No surprises.** Nothing moves, submits or navigates on focus or on input alone (3.2.1, 3.2.2). Layout doesn't shift under the pointer as content loads.
- **The user sets the pace.** Carousels pause on hover and focus and have a pause control. Toasts that matter don't vanish while focused or hovered, and a toast with an action stays until dismissed. Time limits can be extended.
- **Preferences stick.** Theme, sidebar state and similar choices persist, and follow the system setting until the user picks one.
- **Shortcuts.** Frequent actions have keyboard shortcuts. Shortcuts are discoverable and never single printable keys that fire while typing.

## 6. Error prevention and recovery

- **Prevent first.**
  - Constrain input: the right `type`, `inputmode`, `autocomplete`, `min`, `max` and `step`, and choices instead of free text where the set is known.
  - Disable only with a visible reason; prefer explaining on submit.
- **Accept liberally (Postel).** Trim spaces, accept common formats (dates, phone numbers, pasted values), and normalise instead of rejecting.
- **Validate at the right time.** Check a field when it loses focus or on submit, not on every keystroke. Clear an error as soon as it's fixed. On a failed submit, move focus to the summary or the first invalid field.
- **Messages.**
  - Say what went wrong and how to fix it, in the user's words, next to the field.
  - Use "Enter a date after today", not "Invalid input".
  - Never blame the user, and never show stack traces.
- **Keep their work.** A failed submit keeps everything entered, and a network error offers retry without retyping. Leaving a dirty form asks first, or keeps a draft.
- **Server errors** land on the field they belong to. An error for the whole form sits at the top and is announced.

## 7. Familiarity and mental models

- **Jakob's law.** People expect your interface to work like the ones they already use. The logo goes home, search is in the header, a disclosure triangle points the way it opens, and a link looks like a link. Follow the platform (native controls, the WAI-ARIA Authoring Practices patterns) before inventing.
- **Consistency.** The same thing has the same name, look and place everywhere. A design system (tokens and shared parts) enforces it. A deviation needs a reason: if one button is bigger, people wonder why.
- **Recognition over recall.** Show options rather than making people remember them: visible labels, recent items, breadcrumbs, the current step.
- **Match the real world.** Use the reader's words, not internal terms, in a natural order. Buttons start with a verb and say the outcome ("Create account", not "Submit").
- **Visibility of status.** The current page, selection, loading, saving and errors are always visible. Every action gets feedback.

## 8. Cognitive load (Laws of UX)

- **Hick's law and choice overload.** Fewer choices mean faster decisions. Highlight a recommended option, and split complex tasks into steps.
- **Miller's law and chunking.** Group information into meaningful chunks (phone numbers, cards, sections). Don't use "seven" as an arbitrary limit.
- **Fitts's law.** Frequent and important targets are big and near where the pointer or thumb already is. Destructive ones are not.
- **Tesler's law.** Complexity that can't be removed should be handled by the interface, not pushed onto the user. Good defaults, and help in context (tooltips, hints) rather than in a manual.
- **Serial position, peak-end and Von Restorff.** People remember the first, the last and the different. Put key actions first or last, make the end of a flow (success, confirmation) clear and good, and make only what matters stand out.
- **Goal gradient and Zeigarnik.** Show progress in multi-step tasks. Unfinished work is remembered, so let people resume it.
- **Aesthetic-usability effect.** A polished interface is forgiven more, and that can hide real problems. Test behaviour, not looks.
- **Doherty threshold.** Feedback within 400 ms keeps people in flow.
- **Paradox of the active user.** People don't read docs first, so the interface teaches itself through labels, hints and empty states that say what to do.

## Audit checklist

Each finding names the principle, the element (page and selector, or file:line) and the evidence: a measured contrast ratio, a screenshot, a keyboard trace or an axe rule. It also gets a severity:

- **blocker:** fails WCAG 2.2 AA, or stops a task;
- **major:** a clear usability or consistency problem;
- **minor:** polish.

1. **Hierarchy:** one primary action per view, and the most important content first at 375 px and 1280 px.
2. **Layout:** spacing from the scale, aligned edges, concentric radii, no overflow at 320 px.
3. **Color:** tokens only, with contrast ratios measured in light and dark for text, large text and non-text parts, in every state. Nothing is conveyed by color alone, and forced-colors mode is checked.
4. **Type:** sizes, line-height and line length within the ranges above, and readable at 200% zoom.
5. **Motion:** durations and easing within the ranges above, only `transform` and `opacity` animated, and a reduced-motion variant that is still and visible. Nothing blocks input.
6. **Keyboard:** reachable, operable and escapable, with a visible focus ring that isn't covered. Focus returns after dialogs close, and roving focus works in composites.
7. **Names and roles:** every control is named, native elements are used where they fit, and the ARIA pattern matches APG.
8. **Targets:** 24 × 24 CSS px minimum, with no drag-only interaction.
9. **Status:** loading, saving, errors and success are visible and announced, and feedback comes within 400 ms.
10. **Control:** a visible exit and Escape on every overlay or step, undo for reversible destructive actions, confirmation for irreversible ones, and no surprise navigation.
11. **Errors:** constrained inputs, validation on blur or submit, messages that say how to fix, input kept, focus moved to errors.
12. **Familiarity:** conventions followed, the same names and looks for the same things, and verb-first labels.
13. **Consistency across the set:** a component matches its siblings in `@clarusjs/ui` (sizes, radii, focus style, states), and the docs theme matches the UI site where they share a part.
