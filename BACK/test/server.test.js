'use strict';

// Tests rapides du serveur (node --test, aucune dépendance en plus). L'ESP, le
// stockage SQLite et la télémétrie sont remplacés par des doublures : aucun
// réseau, aucune base, aucun vrai iLO ni ESP n'est contacté.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// --- Doublures injectées dans le cache de require, avant de charger le serveur ---
const espCalls = [];
let espFail = false; // simule un ESP qui refuse les ordres
function stub(rel, exports) {
  const file = require.resolve(path.join(__dirname, '..', rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
}
stub('lib/esp.js', {
  getStatus: async () => ({ fans: [] }),
  setFan: async (i, pct) => {
    if (espFail) throw new Error('ESP injoignable');
    espCalls.push(['fan', i, pct]);
    return { fans: [] };
  },
  setAll: async (pct) => { espCalls.push(['all', pct]); return { fans: [] }; },
});
stub('lib/store.js', {
  getLatest: () => null,
  getLast: () => [],
  append: () => {},
  iterateForExport: function* () {},
});
stub('lib/telemetry.js', { emitter: new (require('node:events'))(), start() {} });

const app = require('../server');
const experiment = require('../lib/experiment');
const { parseThermal } = require('../lib/ilo');

let server;
let base;
test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { experiment.stop(); server.close(); });
test.beforeEach(() => { experiment.stop(); espCalls.length = 0; espFail = false; });

const post = (url, body) => fetch(base + url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
const startExp = (over = {}) =>
  post('/api/experiment/start', { fans: [0], from: 20, to: 40, step: 10, dwellSec: 30, others: 'keep', ...over });
const tick = () => new Promise((r) => setTimeout(r, 50));

// --- 1. fans:"all" ---
test('experiment/start accepte fans:"all" et pilote les 4 ventilateurs', async () => {
  const res = await startExp({ fans: 'all' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.cfg.fans, [0, 1, 2, 3]);
  await tick();
  assert.deepEqual(espCalls.filter((c) => c[0] === 'fan').map((c) => c[1]).sort(), [0, 1, 2, 3]);
});

// --- 2. validation ---
test('experiment/start refuse les entrées hors bornes avec un 400 explicite', async () => {
  const bad = [
    { from: -5 },
    { to: 101 },
    { to: 1e9 },
    { step: 0 },
    { step: -10 },
    { step: 'abc' },
    { from: null },
    { dwellSec: 0 },
    { dwellSec: 1e9 },
    { fans: [7] },
    { fans: [-1] },
    { fans: [1.5] },
    { fans: [null] },
    { fans: [''] },
    { fans: [true] },
    { fans: [] },
    { fans: 'tous' },
    { others: 'peut-etre' },
    { from: 0, to: 100, step: 0.01 },            // trop de paliers
    { from: 0, to: 100, step: 1, dwellSec: 3600 }, // plus de 24 h au total
  ];
  for (const over of bad) {
    const res = await startExp(over);
    assert.equal(res.status, 400, `devrait être refusé : ${JSON.stringify(over)}`);
    const body = await res.json();
    assert.match(body.error, /\S/);
  }
  assert.equal(experiment.status().running, false);
  assert.equal(espCalls.length, 0);
});

test('experiment/start accepte une configuration valide et expose la progression', async () => {
  const res = await startExp();
  assert.equal(res.status, 200);
  const st = await (await fetch(base + '/api/experiment')).json();
  assert.equal(st.running, true);
  assert.equal(typeof st.progressPct, 'number');
  assert.equal(typeof st.etaSec, 'number');
  assert.equal(st.currentPct, 20);
});

test('/api/fans/:i et /api/fans refusent pct et index invalides', async () => {
  for (const [url, body] of [
    ['/api/fans/0', { pct: 101 }], ['/api/fans/0', { pct: -1 }], ['/api/fans/0', { pct: null }],
    ['/api/fans/0', {}], ['/api/fans/4', { pct: 50 }], ['/api/fans/abc', { pct: 50 }],
    ['/api/fans', { pct: 1000 }],
  ]) {
    assert.equal((await post(url, body)).status, 400, `${url} ${JSON.stringify(body)}`);
  }
  assert.equal(espCalls.length, 0);
  assert.equal((await post('/api/fans/3', { pct: 50 })).status, 200);
  assert.deepEqual(espCalls, [['fan', 3, 50]]);
});

// --- 3. plus d'action par GET ---
test('GET /api/set n\'existe plus et ne touche pas à l\'ESP', async () => {
  const res = await fetch(`${base}/api/set?i=all&pct=0`);
  assert.equal(res.status, 404);
  assert.equal(espCalls.length, 0);
});

test('POST /api/set valide ses entrées', async () => {
  for (const body of [{ i: 'all' }, { pct: 10 }, { i: 9, pct: 10 }, { i: null, pct: 10 }, { i: 0, pct: 200 }]) {
    assert.equal((await post('/api/set', body)).status, 400, JSON.stringify(body));
  }
  assert.equal(espCalls.length, 0);
  assert.equal((await post('/api/set', { i: 'all', pct: 0 })).status, 200);
  assert.equal((await post('/api/set', { i: 2, pct: 35 })).status, 200);
  assert.deepEqual(espCalls, [['all', 0], ['fan', 2, 35]]);
});

test('un formulaire inter-sites (non JSON) ne peut pas régler un ventilateur', async () => {
  const res = await fetch(base + '/api/fans/0', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'pct=100',
  });
  assert.equal(res.status, 400);
  assert.equal(espCalls.length, 0);
});

// --- 4. iLO 4 : CurrentReading (réponse simulée, PAS un vrai iLO) ---
test('parseThermal lit CurrentReading (forme iLO 4) et se replie sur Reading', () => {
  const ilo4 = {
    Temperatures: [
      { Name: '01-Inlet Ambient', ReadingCelsius: 22 },
      { Name: '02-CPU 1', ReadingCelsius: 40 },
      { Name: '99-Absent', ReadingCelsius: null },
    ],
    Fans: [
      { Name: 'Fan 1', CurrentReading: 18, ReadingUnits: 'Percent', Status: { State: 'Enabled' } },
      { Name: 'Fan 2', CurrentReading: 0, ReadingUnits: 'Percent' },
      { Name: 'Fan 3', CurrentReading: null },
    ],
  };
  const r = parseThermal(ilo4);
  assert.deepEqual(r.temps.map((t) => t.celsius), [22, 40]);
  assert.deepEqual(r.fans, [
    { name: 'Fan 1', reading: 18, units: 'Percent' },
    { name: 'Fan 2', reading: 0, units: 'Percent' },
  ]);

  const autre = parseThermal({ Fans: [{ Name: 'F', Reading: 5400, ReadingUnits: 'RPM' }] });
  assert.deepEqual(autre.fans, [{ name: 'F', reading: 5400, units: 'RPM' }]);
  assert.deepEqual(parseThermal({}), { temps: [], fans: [] });
});

// --- 5. ordre refusé par l'ESP : signalé dans l'état de l'expérience ---
test("un ordre refusé par l'ESP est signalé dans /api/experiment", async () => {
  espFail = true;
  const res = await startExp();
  assert.equal(res.status, 200);
  await tick();
  const st = await (await fetch(base + '/api/experiment')).json();
  assert.ok(st.espErrors >= 1);
  assert.match(st.lastError, /ESP injoignable/);
  // une expérience suivante repart à zéro
  espFail = false;
  await post('/api/experiment/stop', {});
  await startExp();
  await tick();
  const st2 = await (await fetch(base + '/api/experiment')).json();
  assert.equal(st2.espErrors, 0);
  assert.equal(st2.lastError, null);
});
