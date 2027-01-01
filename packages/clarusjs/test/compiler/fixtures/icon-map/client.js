import { state, on as __cl_on, block as __cl_block, escape as __cl_escape, attrHtml as __cl_attrHtml, blockHtml as __cl_blockHtml } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const tab = state(__cl_state && "tab" in __cl_state ? __cl_state.tab : 'launch')

  __cl_on(__cl_root, 0, "click", ($event) => { tab.set('fav') });
  __cl_block(__cl_root, 0, () => ((tab.get()) === "launch" || (tab.get()) === "go" ? 0 : (tab.get()) === "fav" ? 1 : -1), [
    { html: () => "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" data-icon=\"test:rocket\" aria-hidden=\"true\" class=\"tab-icon\"><path d=\"M4 20 20 4\"/></svg>", wire: () => {} },
    { html: () => "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" data-icon=\"test:star\" aria-hidden=\"true\" class=\"tab-icon\"><path d=\"M12 2 15 9\"/></svg>", wire: () => {} },
  ]);
}
export { __cl_attach as attach }
