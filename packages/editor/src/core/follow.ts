// How a behaviour follows an editor (#2117 review): createEditor() records an effect here, so on an editor with
// clarusjs signals a behaviour's callbacks (a bubble's show()) still track the app's signals they read. An editor
// from createEditorCore() has none: the behaviour follows its subscribe(). No clarusjs here, so a page with only
// the core imports none.
export const followers = new WeakMap<object, (update: () => void) => () => void>()
