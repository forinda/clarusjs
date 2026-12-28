// Runs on every page's <head> after the title template and site tags (see the head option in vite.config.ts).
// Google Tag Manager: fragment navigation keeps the head, so it loads once per full page load. Left out of the build
// the browser tests run (NO_ANALYTICS): they don't depend on the network or count as visits. #916·8: it was most of
// the mobile blocking time, so it's injected once the page is idle (or on the first interaction), never fetched while
// the page loads.
const gtm = `<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  (function () {
    var done = false;
    function go() {
      if (done) return;
      done = true;
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-T4LNFLW4';
      document.head.appendChild(s);
    }
    addEventListener('load', function () { window.requestIdleCallback ? requestIdleCallback(go, { timeout: 4000 }) : setTimeout(go, 2000) });
    ['pointerdown', 'keydown', 'scroll'].forEach(function (e) { addEventListener(e, go, { once: true, passive: true }) });
  })();
</script>`

export function transformHead(head: string): string {
  return `${head}<meta name="generator" content="clarusjs">${process.env.NO_ANALYTICS ? '' : gtm}`
}
