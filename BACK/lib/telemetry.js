'use strict';

// Poller de télémétrie : à intervalle régulier (POLL_INTERVAL), interroge
// l'ESP32 + l'iLO, construit un échantillon, le stocke et le diffuse aux
// abonnés SSE via un EventEmitter. Ne plante jamais même si ESP/iLO tombent.

const { EventEmitter } = require('events');
const esp = require('./esp');
const ilo = require('./ilo');
const store = require('./store');
const experiment = require('./experiment');
const config = require('./config');

const emitter = new EventEmitter();
emitter.setMaxListeners(50); // plusieurs clients SSE potentiels

let timer = null;

// Normalise le snapshot iLO vers la forme attendue par le front :
//   null                              -> iLO non configuré ("désactivé")
//   { ok:false, ... }                 -> configuré mais injoignable ("erreur")
//   { ok:true, cpuTemps, oemFans, powerW }
function buildIlo(snap) {
  if (snap) {
    return {
      ok: true,
      cpuTemps: (snap.temps || []).map((t) => ({ label: t.name, c: t.celsius })),
      oemFans: (snap.fans || []).map((f) => ({ label: f.name, pct: f.reading, units: f.units })),
      powerW: typeof snap.power === 'number' ? snap.power : null,
    };
  }
  return ilo.isConfigured() ? { ok: false, cpuTemps: [], oemFans: [], powerW: null } : null;
}

// Un cycle de collecte : ESP + iLO en parallèle, marquage avec l'expé courante, stockage, diffusion.
// Forme de l'échantillon (contrat partagé avec le front, cf. src/lib/telemetry.js) :
//   { t:<ms epoch>, fans:[{i,name,rpm,duty}], espOk, ilo:{...}|null, exp:{id,step}|null }
async function tick() {
  const [espStatus, iloSnapshot] = await Promise.all([
    esp.getStatus(),
    ilo.getSnapshot(),
  ]);

  const expState = experiment.status();

  const sample = {
    t: Date.now(),
    fans: espStatus && Array.isArray(espStatus.fans)
      ? espStatus.fans.map((f) => ({ i: f.i, name: f.name, rpm: f.rpm, duty: f.duty }))
      : [],
    espOk: Boolean(espStatus),
    ilo: buildIlo(iloSnapshot),
    exp: expState.running ? { id: expState.id, step: expState.currentStep } : null,
  };

  store.append(sample);
  emitter.emit('sample', sample);
}

// Démarre le poller. Sans effet si déjà démarré.
function start() {
  if (timer) return;

  tick().catch((err) => console.error(`[telemetry] tick initial en échec : ${err.message}`));

  const intervalMs = Math.max(1, config.pollIntervalSec) * 1000;
  timer = setInterval(() => {
    tick().catch((err) => console.error(`[telemetry] tick en échec : ${err.message}`));
  }, intervalMs);
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { start, stop, emitter };
