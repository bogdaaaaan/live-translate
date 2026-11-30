// Dev server: serves the app on http://localhost:8000 (this machine only) with no caching, and
// live-reloads open pages when a file changes. CSS is swapped in place, so the floating window
// stays open while you tweak styles; any other change reloads the page.
// No dependencies. Usage: npm start   (add -- --no-open to skip opening Chrome)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8000;   // keep 8000: the installed app and saved key belong to that address
const PAGE = '/live-translator.html';
const WATCH = ['live-translator.html', 'src', 'manifest.webmanifest', 'sw.js'];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

// Injected into the page: listens for changes on /__reload
const CLIENT = `<script>(() => {
  new EventSource('/__reload').onmessage = e => {
    if (e.data !== 'css') return location.reload();
    const pip = window.LT && LT.float && LT.float.window;
    for (const d of [document, pip && pip.document].filter(Boolean))
      for (const l of d.querySelectorAll('link[rel=stylesheet]')) l.href = l.href.replace(/\\?.*$/, '') + '?t=' + Date.now();
  };
})();</script>`;

const clients = new Set();

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/__reload') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  const file = path.join(ROOT, url === '/' ? PAGE : url);
  const rel = path.relative(ROOT, file);
  if (rel.startsWith('..') || rel.split(path.sep).some(p => p.startsWith('.') || p === 'node_modules')) {
    res.writeHead(403); return res.end('Forbidden');
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(file);
    if (ext === '.html') data = data.toString().replace('</body>', CLIENT + '\n</body>');
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

// Several saves in a row → one message: 'css' if only stylesheets changed, else 'reload'
let changed = new Set(), timer = null;
for (const p of WATCH) {
  fs.watch(path.join(ROOT, p), { recursive: true }, (_, name) => {
    changed.add(String(name || p));
    clearTimeout(timer);
    timer = setTimeout(() => {
      const msg = [...changed].every(n => n.endsWith('.css')) ? 'css' : 'reload';
      changed = new Set();
      for (const c of clients) c.write(`data: ${msg}\n\n`);
    }, 80);
  });
}

server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use: is the dev server already running?` : e.message);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}${PAGE}`;
  console.log(`Live Lesson: ${url}  (live reload on, Ctrl+C to stop)`);
  if (!process.argv.includes('--no-open')) exec(`open -a "Google Chrome" "${url}"`);
});
