const test = require('node:test');
const assert = require('node:assert/strict');
const { load, words, toWords } = require('./harness');

test('float: button hidden when Chrome has no Document Picture-in-Picture', async () => {
  const sim = load({ mode: 'subs' });
  assert.equal(sim.doc.querySelector('#floatBtn').hidden, true);
});

test('float: transcript moves into the floating window, keeps working, and comes back on close', async () => {
  const sim = load({ mode: 'subs', pip: true });
  assert.equal(sim.doc.querySelector('#floatBtn').hidden, false);
  sim.doc.querySelector('#floatBtn').click();
  await sim.advance(10);
  const pd = sim.pip.document;
  assert.ok(pd.querySelector('#out'));                         // transcript is in the window
  assert.equal(sim.doc.querySelector('#out'), null);
  assert.ok(sim.doc.body.classList.contains('floating'));      // main page shows the note
  assert.ok(pd.querySelector('link[rel=stylesheet]').href.endsWith('src/style.css'));
  assert.ok(pd.body.classList.contains('subs'));               // mode copied to the window

  await sim.start();
  await sim.speak(words(12));
  await sim.silence(2000);
  const ps = [...pd.querySelectorAll('p.sub')].map(p => p.textContent);
  assert.deepEqual(ps.map(toWords), [words(12)]);
  assert.equal(pd.querySelector('#hint'), null);              // hint removed inside the window too

  sim.doc.querySelector('#bigger').click();                    // font size follows
  await sim.advance(10);
  assert.match(pd.documentElement.style.cssText, /--fs/);

  sim.pip.close();
  const back = sim.doc.querySelector('#out');
  assert.ok(back);
  assert.equal(back.previousElementSibling.id, 'floatNote');   // back in its original place
  assert.ok(!sim.doc.body.classList.contains('floating'));
  assert.deepEqual(sim.paragraphs().map(toWords), [words(12)]);
});
