// Soniox real-time speech recognition + translation (paid, your own API key).
// One WebSocket carries the audio (MediaRecorder webm/opus) and returns German tokens and,
// in translate mode, English tokens. Soniox decides itself where a segment ends (<end>
// token at a real pause), so the mic-level pause rule is not used with this engine.
// Docs: https://docs.soniox.com/api-reference/stt/websocket-api
(() => {
  const LT = globalThis.LT ??= {};
  const ENDPOINT = 'wss://stt-rt.soniox.com/transcribe-websocket';
  const FATAL = new Set([400, 401, 402, 403]);   // bad request / key / empty balance: retrying won't help

  let running = false, ws = null, rec = null, stream = null, o = null, retryTimer = null, restarting = false;
  let cur = null, prev = null;                   // current segment, and the ended one still receiving English

  const newSeg = () => ({ de: '', deLive: '', en: '', enLive: '', ended: false, done: false });

  function config() {
    const c = {
      model: 'stt-rt-v6',
      audio_format: 'auto',
      language_hints: ['de'],
      enable_endpoint_detection: true,
      max_endpoint_delay_ms: Math.max(500, Math.min(3000, o.pauseMs())),
    };
    const topic = o.topic(), terms = o.words();
    if (topic || terms.length) c.context = { ...(topic && { general: [{ key: 'topic', value: topic }] }), ...(terms.length && { terms }) };
    if (o.translate()) c.translation = { type: 'one_way', target_language: 'en' };
    return c;
  }

  // Each response: new final tokens (sent once) + ALL current non-final tokens (replace the last ones).
  // English tokens follow their German ones; English that arrives after <end> belongs to the
  // ended segment until the next German token starts a new one.
  function onTokens(tokens) {
    cur.deLive = cur.enLive = '';
    if (prev) prev.enLive = '';
    for (const t of tokens) {
      if (t.text === '<end>') {
        if (!cur.de.trim()) continue;            // nothing said: ignore
        cur.ended = true;
        if (prev && !prev.done) { prev.done = true; o.onSegment(prev); }
        prev = cur; cur = newSeg();
        o.onSegment(prev);
      } else if (t.translation_status === 'translation') {
        const s = prev && !prev.done && !cur.de && !cur.deLive ? prev : cur;
        if (t.is_final) s.en += t.text; else s.enLive += t.text;
      } else {
        if (prev && !prev.done) { prev.done = true; o.onSegment(prev); }
        if (t.is_final) cur.de += t.text; else cur.deLive += t.text;
      }
    }
    if (prev && !prev.done) o.onSegment(prev);
    o.onSegment(cur);
  }

  // Connection lost or stopped: keep what was heard as a finished segment
  function flush() {
    if (cur && (cur.de + cur.deLive).trim()) {
      cur.de += cur.deLive; cur.deLive = ''; cur.en += cur.enLive; cur.enLive = '';
      cur.ended = true;
      if (prev && !prev.done) { prev.done = true; o.onSegment(prev); }
      prev = cur; cur = newSeg();
      o.onSegment(prev);
    }
    if (prev && !prev.done) { prev.en += prev.enLive; prev.enLive = ''; prev.done = true; o.onSegment(prev); }
    prev = null;
    if (cur) o.onSegment(cur);
  }

  function connect() {
    const sock = ws = new WebSocket(ENDPOINT, ['soniox-api-key', o.key]);   // browsers can't set headers: key goes in the protocols list
    sock.onopen = () => {
      sock.send(JSON.stringify(config()));
      rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      rec.ondataavailable = e => { if (e.data.size && sock.readyState === 1) sock.send(e.data); };
      rec.start(100);                            // 100 ms chunks: low latency
      o.onChange();
    };
    sock.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.error_code) {
        if (FATAL.has(m.error_code)) { stopAll(); o.onFatal(errorText(m)); return; }
        o.onError('Soniox: ' + (m.error_message || m.error_type) + ', retrying');
        return;
      }
      if (m.tokens && m.tokens.length) { o.onHeard(); onTokens(m.tokens); }
    };
    sock.onclose = () => {
      if (sock !== ws) return;
      try { rec && rec.state !== 'inactive' && rec.stop(); } catch (e) {}
      flush();
      // dropped connection / 300 min stream limit: reconnect (at once if we closed it on purpose)
      if (running) retryTimer = setTimeout(() => running && connect(), restarting ? 0 : 1000);
      restarting = false;
    };
  }

  function errorText(m) {
    if (m.error_code === 401) return 'Soniox API key is invalid';
    if (m.error_code === 402) return 'Soniox balance is empty: top it up in the Soniox Console';
    return 'Soniox: ' + (m.error_message || m.error_type);
  }

  function stopAll() {
    running = false;
    clearTimeout(retryTimer);
    const sock = ws; ws = null;
    // empty text frame = end of stream; only after the recorder has handed over its last chunk
    const endStream = () => { try { if (sock && sock.readyState === 1) sock.send(''); } catch (e) {} };
    if (rec && rec.state !== 'inactive') { rec.onstop = endStream; try { rec.stop(); } catch (e) { endStream(); } }
    else endStream();
    if (sock) {
      setTimeout(() => { try { sock.close(); } catch (e) {} }, 3000);  // let the last finals arrive first
      sock.onmessage = e => { const m = JSON.parse(e.data); if (m.tokens && m.tokens.length) onTokens(m.tokens); };
      sock.onclose = () => { flush(); stream && stream.getTracks().forEach(t => t.stop()); stream = null; };
    } else if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  }

  LT.soniox = {
    // opts: { key, topic(), words(), translate(), pauseMs(),
    //         onSegment(seg), onChange(), onHeard(), onError(msg), onFatal(msg) }
    // seg: { de, deLive, en, enLive, ended, done } — done = no more English will arrive
    async start(opts) {
      o = opts; running = true;
      cur = newSeg(); prev = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) { running = false; o.onFatal('microphone blocked (' + e.name + ')'); return; }
      if (running) connect();
    },
    stop: stopAll,
    // New settings (e.g. mode → translation on/off): reconnect with a fresh config
    restart() { if (running && ws) { restarting = true; ws.close(); } },
  };
})();
