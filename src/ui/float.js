// Floating window: moves the transcript into an always-on-top window (Chrome's Document
// Picture-in-Picture) so it can sit over other apps. Closing that window puts it back.
// The transcript element itself moves, so all transcript code keeps working unchanged.
(() => {
  const LT = globalThis.LT ??= {};
  const out = document.querySelector('#out');
  let pip = null, marker = null, observer = null;

  // Mode/German/font-size are set on the main page's <body>/<html>: copy them to the window
  const mirror = () => {
    pip.document.body.className = document.body.className;
    pip.document.documentElement.style.cssText = document.documentElement.style.cssText;
  };

  async function open() {
    if (pip) { pip.focus(); return; }
    const w = await documentPictureInPicture.requestWindow({ width: 900, height: 280 });
    pip = w;
    const d = w.document;
    d.title = document.title;
    for (const l of document.querySelectorAll('link[rel=stylesheet]')) {
      const c = d.createElement('link'); c.rel = 'stylesheet'; c.href = l.href; d.head.append(c);
    }
    marker = document.createComment('transcript is in the floating window');
    out.before(marker);
    d.body.append(out);
    document.body.classList.add('floating');
    mirror();
    observer = new MutationObserver(mirror);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    out.scrollTop = out.scrollHeight;
    w.addEventListener('pagehide', () => {
      observer.disconnect();
      marker.replaceWith(out);
      document.body.classList.remove('floating');
      pip = null;
      out.scrollTop = out.scrollHeight;
    });
  }

  LT.float = {
    supported: 'documentPictureInPicture' in globalThis,
    open,
    get window() { return pip; },        // the floating window, or null (used by live reload for CSS)
  };
})();
