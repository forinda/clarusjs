import { state, holes as __cl_holes, text as __cl_text, on as __cl_on } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const log = state(__cl_state && "log" in __cl_state ? __cl_state.log : '')

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => log.get());
  __cl_on(__cl_root, 0, "keydown", ($event) => { if (!(!$event.isComposing && $event.keyCode != 229 && ($event.key === "Enter") && !$event.ctrlKey && !$event.shiftKey && !$event.altKey && !$event.metaKey)) return; log.set('search') });
  __cl_on(__cl_root, 0, "keydown", ($event) => { if (!(!$event.isComposing && $event.keyCode != 229 && ($event.key === "Enter") && $event.ctrlKey && !$event.shiftKey && !$event.altKey && !$event.metaKey)) return; log.set('search all') });
  __cl_on(__cl_root, 1, "auxclick", ($event) => { if (!(($event.button === 1))) return; log.set('new tab') });
  __cl_on(__cl_root, 1, "click", ($event) => { if (!(($event.button === 0) && !$event.ctrlKey && !$event.shiftKey && !$event.altKey && !$event.metaKey)) return; log.set('open') });
  __cl_on(__cl_root, 1, "contextmenu", ($event) => { if (!(($event.button === 2))) return; $event.preventDefault(); log.set('menu') });
}
export { __cl_attach as attach }
