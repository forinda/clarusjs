import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

async function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <server-script> has no <slot /> for the content passed to it" : "[clarusjs] <server-script> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <server-script> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const { limit = 3 } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["limit"]), ...__cl_opts?.marks };
  const res = await fetch('https://jsonplaceholder.typicode.com/posts')
  const posts = (await res.json()).slice(0, limit)
  return "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-server-script-rc081g", (__cl_class)].join("")) + ">\n<h1>Latest posts</h1>\n" + ((__cl_l) => __cl_l.length ? __cl_l.map(__cl_row("src/components/server-script.tscl:11:15: @for (post of posts)", (post, $index) => "\n  <h2>" + __cl_escape(post.title) + "</h2>\n")).join("") : "")(__cl_rows(posts, "src/components/server-script.tscl:11:15: @for (post of posts)")) + "\n</div>";
}
export { __cl_render as render }
