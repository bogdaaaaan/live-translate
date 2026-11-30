const test = require('node:test');
const assert = require('node:assert/strict');
const { load, words } = require('./harness');

const KEY = 'test-key-not-real';
const de = (text, fin = true) => ({ text, is_final: fin, translation_status: 'original' });
const en = (text, fin = true) => ({ text, is_final: fin, translation_status: 'translation' });
const end = () => ({ text: '<end>', is_final: true });

test('soniox: key goes in the protocols list, config has context and no api_key', async () => {
  const sim = load({ mode: 'subs', soniox: KEY, vocab: 'Primärschlüssel, Tabelle' });
  await sim.start();
  assert.equal(sim.sockets.length, 1);
  assert.equal(sim.recs.length, 0);                           // Chrome recognition not used
  assert.equal(sim.ws().url, 'wss://stt-rt.soniox.com/transcribe-websocket');
  assert.deepEqual([...sim.ws().protocols], ['soniox-api-key', KEY]);   // copy: array comes from the page's realm
  const c = sim.config();
  assert.equal(c.model, 'stt-rt-v6');
  assert.equal(c.audio_format, 'auto');
  assert.deepEqual(c.language_hints, ['de']);
  assert.equal(c.enable_endpoint_detection, true);
  assert.equal(c.max_endpoint_delay_ms, 1000);
  assert.deepEqual(c.context.terms, ['Primärschlüssel', 'Tabelle']);
  assert.equal(c.api_key, undefined);
  assert.equal(c.translation, undefined);                     // subtitles: don't pay for translation
  assert.equal(sim.recorders[0].timeslice, 100);
  assert.match(sim.status(), /Soniox/);
});

test('soniox subs: subword tokens across messages, one paragraph per <end>, no mic-pause split', async () => {
  const sim = load({ mode: 'subs', soniox: KEY });
  await sim.start();
  await sim.sx({ tokens: [de('Heute'), de(' spre', false)] });
  await sim.sx({ tokens: [de(' sprechen'), de(' wir'), de(' über'), de(' Daten'), de('banken', false)] });
  assert.equal(sim.paragraphs().at(-1), 'Heute sprechen wir über Datenbanken');   // no "Daten banken"
  await sim.silence(5000);                                    // a long mic pause alone does not end it
  assert.equal(sim.paragraphs().length, 1);
  assert.equal(sim.doc.querySelectorAll('p.sub .txt').length, 1);
  await sim.sx({ tokens: [de('banken'), de('.'), end()] });
  await sim.sx({ tokens: [de(' Dann'), de(' weiter', false)] });
  assert.deepEqual(sim.paragraphs(), ['Heute sprechen wir über Datenbanken.', 'Dann weiter']);
  assert.deepEqual(sim.calls, { smart: [], fast: [], google: [] });
});

test('soniox translate: one block per segment with Soniox English, late English joins the ended block', async () => {
  const sim = load({ mode: 'translate', soniox: KEY });
  await sim.start();
  assert.deepEqual(sim.config().translation, { type: 'one_way', target_language: 'en' });
  await sim.sx({ tokens: [de('Guten'), de(' Morgen'), en('Good'), en(' mor', false)] });
  assert.equal(sim.doc.querySelector('#interim .en').textContent, 'Good mor');
  await sim.sx({ tokens: [end()] });
  let [b] = sim.blocks();
  assert.deepEqual(b, { en: 'Good', de: 'Guten Morgen.' });
  await sim.sx({ tokens: [en(' morning.')] });                 // English still arriving after <end>
  assert.equal(sim.blocks()[0].en, 'Good morning.');
  assert.ok(sim.doc.querySelector('.line:not(#interim)').classList.contains('pending'));
  await sim.sx({ tokens: [de('Wie', false)] });               // next segment starts → block is done
  assert.ok(!sim.doc.querySelector('.line:not(#interim)').classList.contains('pending'));
  assert.equal(sim.blocks().length, 1);
  assert.deepEqual(sim.calls, { smart: [], fast: [], google: [] });   // no Chrome/Google translation
});

test('soniox: empty balance (402) switches to Chrome and keeps listening', async () => {
  const sim = load({ mode: 'subs', soniox: KEY });
  await sim.start();
  await sim.sx({ tokens: [], error_code: 402, error_type: 'payment_required', error_message: 'Balance exhausted' });
  assert.match(sim.status(), /balance is empty.*switched to Chrome/);
  assert.equal(sim.recs.length, 1);
  await sim.speak(words(5));
  await sim.silence(2000);
  assert.equal(sim.paragraphs().length, 1);
  assert.match(sim.status(), /switched to Chrome/);           // warning stays visible
});

test('soniox: no key → Chrome with a warning', async () => {
  const sim = load({ mode: 'subs', soniox: '' });
  await sim.start();
  assert.equal(sim.sockets.length, 0);
  assert.equal(sim.recs.length, 1);
  assert.match(sim.status(), /Soniox key missing/);
});

test('soniox: dropped connection keeps what was heard and reconnects', async () => {
  const sim = load({ mode: 'subs', soniox: KEY });
  await sim.start();
  await sim.sx({ tokens: [de('Hallo'), de(' zusammen', false)] });
  sim.ws().close();                                           // network drop
  await sim.advance(100);
  assert.deepEqual(sim.paragraphs(), ['Hallo zusammen.']);
  await sim.advance(1000);
  assert.equal(sim.sockets.length, 2);
  assert.equal(sim.config(1).model, 'stt-rt-v6');
});

test('soniox: switching to translate mode reconnects with translation on', async () => {
  const sim = load({ mode: 'subs', soniox: KEY });
  await sim.start();
  const sel = sim.doc.querySelector('#mode');
  sel.value = 'translate';
  sel.dispatchEvent(new sim.window.Event('change'));
  await sim.advance(50);
  assert.equal(sim.sockets.length, 2);
  assert.deepEqual(sim.config(1).translation, { type: 'one_way', target_language: 'en' });
});

test('soniox: Stop ends the stream with an empty frame', async () => {
  const sim = load({ mode: 'subs', soniox: KEY });
  await sim.start();
  sim.doc.querySelector('#toggle').click();
  assert.equal(sim.ws().sent.at(-1), '');
  assert.equal(sim.ws().sent.at(-2).last, true);              // the last audio chunk goes BEFORE the end frame
  await sim.advance(5000);
  assert.equal(sim.sockets.length, 1);                        // no reconnect after Stop
});
