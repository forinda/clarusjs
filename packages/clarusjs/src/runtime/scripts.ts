// The scripts of a page put in by a swap or a client navigation (#904·8), run as a load runs them: a script parsed into
// another document never runs, so each is made again here. In order, an external one loaded (or failed) before the
// next, as an embed's `<script src>` then `<script>` expects. Not one inside a <noscript> (the other document parsed
// it as markup), nor a nomodule one, nor, on a page with a nonce, one without that nonce; the copy gets the nonce as a property (once a
// script is in the page, browsers hide its nonce attribute, so copying the markup would drop it). A data script
// (JSON) is made again too, and stays data. A script of another document (a parsed page's head) runs at the head's end, then leaves.

/** The page's script nonce, if its policy uses one (browsers hide the attribute's value, not the property). */
export const nonce = globalThis.document?.querySelector<HTMLScriptElement>('script[nonce]')?.nonce ?? ''

export async function runScripts(scripts: Iterable<HTMLScriptElement>): Promise<void> {
  for (const o of [...scripts]) {
    // its type as the HTML standard reads it; nomodule: a browser with modules never runs a classic one (nor fires its
    // load, #1711 review), a module one it runs
    const type = o.type.trim().toLowerCase()
    if (o.closest('noscript') || (o.noModule && type != 'module') || (nonce && o.nonce != nonce)) continue
    const n = document.createElement('script')
    for (const a of o.attributes) n.setAttribute(a.name, a.value)
    n.nonce = nonce
    n.text = o.text
    // waited for only if it is JavaScript that loads (a data script's src loads nothing); by listeners, so its own
    // onload attribute still runs
    // (any JavaScript MIME type the standard runs: text/javascript1.5, text/jscript…)
    const loaded = n.src && /^(|module|(text|application)\/(x-)?(java|ecma)script|text\/(javascript1\.[0-5]|jscript|livescript))$/.test(type) && new Promise((done) => ['load', 'error'].map((e) => n.addEventListener(e, done)))
    // in the page: in its place; another document's (a head): at the head's end, then gone once it has run
    const here = o.ownerDocument == document
    here ? o.replaceWith(n) : document.head.append(n)
    await loaded
    here || n.remove()
  }
}
