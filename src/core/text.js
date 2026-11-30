// Small text helpers shared by all modules.
// Every file is a plain <script> (not an ES module) so the page still opens from file://.
// Modules share one namespace object: window.LT.
(() => {
  const LT = globalThis.LT ??= {};

  LT.text = {
    split: t => (t || '').trim().split(/\s+/).filter(Boolean),
    cap: t => t.charAt(0).toUpperCase() + t.slice(1),
    // A finished sentence: capital first letter, ends with . ! ? or …
    finish(t) {
      t = LT.text.cap(t.trim());
      return !t || /[.!?…]$/.test(t) ? t : t.replace(/[,;:]$/, '') + '.';
    },
  };
})();
