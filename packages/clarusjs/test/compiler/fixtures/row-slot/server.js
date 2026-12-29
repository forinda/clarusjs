import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, rowFills as __cl_rowFills, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, slot as __cl_slot, join as __cl_join, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && !["person"].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <row-slot> has no <slot /> for the content passed to it" : "[clarusjs] <row-slot> has no slot \"" + __cl_k + '"');
  const { people } = __cl_props;
  const props = { people };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["people","data-cl-persist"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  let query = ('')
  let added = ([])
  const add = () => {
    const name = query.trim()
    if (!name) return
    added = [...added, { id: `new-${added.length}`, name, role: 'New' }]
    query = ''
  }
  return __cl_island("row-slot", "/src/components/row-slot.tscl?import", { people, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_attrHtml("class", ["row-pick cl-c-row-slot-1yljq1g", (__cl_class)].join("")) + __cl_passedHtml(__cl_attrs, ["class","style"]) + __cl_attrHtml("style", (__cl_attrs.style)) + ">\n  <label>Filter, or name someone new <input" + __cl_attrHtml("data-cl-path", ("")) + __cl_attrHtml("value", (query)) + " data-cl-a=\"0\" data-cl-e=\"0\"></label>\n  <button type=\"button\" data-cl-e=\"1\">Add</button>\n  <ul>\n    " + __cl_forHtml(0, __cl_rows([...props.people, ...added].filter((p) => p.name.toLowerCase().includes(query.toLowerCase())), "src/components/row-slot.tscl:18:21: @for (person of [...props.people, ...added].filter((p) => p.name.toLowerCase().includes(query.toLowerCase())))"), __cl_row("src/components/row-slot.tscl:18:21: @for (person of [...props.people, ...added].filter((p) => p.name.toLowerCase().includes(query.toLowerCase())))", (person, $index) => "\n      <li>" + __cl_join(["<!--[0-->", "<!--[s-->", __cl_slot(__cl_slots?.["person"], { person: person }, () => "•", __cl_cx), "<!--]s-->", "<!--]-->"]) + "</li>\n    "), null, __cl_row("src/components/row-slot.tscl:18:21: @for (person of [...props.people, ...added].filter((p) => p.name.toLowerCase().includes(query.toLowerCase())))", (person, $index) => person.id)) + "\n  </ul>\n</div>", { query, added }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"], __cl_rowFills(__cl_slots, ["person"]));
}
export { __cl_render as render }
