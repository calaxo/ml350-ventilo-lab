'use strict';

// Moteur d'expériences séquentielles et annulable : balaie un ou plusieurs
// ventilateurs sur une plage de duty (from -> to par pas de step), en
// attendant dwellSec à chaque palier. S'appuie sur esp.setFan pour piloter
// l'ESP ; le poller de télémétrie (lib/telemetry.js) interroge status() à
// chaque tick pour marquer les échantillons avec l'id d'expérience courant.

const esp = require('./esp');

const NB_FANS = 4; // FAN1..FAN4

// Plafonds de validation (évitent un tableau de paliers géant ou une expérience sans fin).
const MAX_STEPS = 200;           // nombre maximal de paliers
const MAX_DWELL_SEC = 3600;      // durée maximale d'un palier
const MAX_TOTAL_SEC = 24 * 3600; // durée totale maximale d'une expérience

function initialState() {
  return {
    running: false,
    id: null,
    cfg: null,
    currentStep: null, // { fans:[...], duty }
    stepIndex: -1,
    totalSteps: 0,
    startedAt: null,
    cancelled: false,
    espErrors: 0,      // ordres refusés ou sans réponse de l'ESP depuis le début
    lastError: null,   // dernier message d'erreur de l'ESP
  };
}

let state = initialState();
let dwellTimer = null;

function buildSteps(from, to, step) {
  const s = Math.abs(step) || 1;
  const steps = [];
  if (from <= to) {
    for (let v = from; v <= to; v += s) steps.push(v);
  } else {
    for (let v = from; v >= to; v -= s) steps.push(v);
  }
  return steps;
}

// Garde trace d'un ordre refusé par l'ESP : visible dans l'état de l'expérience.
function noteEspError(msg) {
  state.espErrors += 1;
  state.lastError = msg;
  console.error(`[experiment] ${msg}`);
}

// Applique un palier de duty aux ventilos ciblés, en gérant l'option "others".
async function applyStep(cfg, duty) {
  const targets = new Set(cfg.fans);

  if (cfg.others === 'off') {
    for (let i = 0; i < NB_FANS; i++) {
      if (targets.has(i)) continue;
      try {
        await esp.setFan(i, 0);
      } catch (err) {
        noteEspError(`mise à 0 du ventilo ${i} échouée : ${err.message}`);
      }
    }
  }

  for (const i of targets) {
    try {
      await esp.setFan(i, duty);
    } catch (err) {
      noteEspError(`setFan(${i}, ${duty}) échoué : ${err.message}`);
    }
  }
}

function wait(ms) {
  return new Promise((resolve) => {
    dwellTimer = setTimeout(resolve, ms);
  });
}

// Boucle séquentielle. `expId` sert de garde : si une autre expé a démarré
// entre-temps (ou que celle-ci a été stoppée), la boucle s'arrête proprement.
async function runLoop(cfg, expId) {
  const steps = buildSteps(cfg.from, cfg.to, cfg.step);
  state.totalSteps = steps.length;

  for (let i = 0; i < steps.length; i++) {
    if (state.id !== expId || state.cancelled) return;

    const duty = steps[i];
    state.stepIndex = i;
    state.currentStep = { fans: cfg.fans, duty };

    await applyStep(cfg, duty);

    if (state.id !== expId || state.cancelled) return;
    await wait(Math.max(0, cfg.dwellSec) * 1000);
  }

  if (state.id === expId && !state.cancelled) {
    finish();
  }
}

function finish() {
  if (dwellTimer) clearTimeout(dwellTimer);
  dwellTimer = null;
  state.running = false;
  state.currentStep = null;
}

// Vérifie et borne la configuration. Lève une Error au message clair (-> HTTP 400).
function validateConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') throw new Error('Configuration manquante.');
  if (!Array.isArray(cfg.fans) || cfg.fans.length === 0) {
    throw new Error("fans doit être \"all\" ou un tableau non vide d'index de ventilateurs.");
  }
  if (cfg.fans.some((i) => !Number.isInteger(i) || i < 0 || i >= NB_FANS)) {
    throw new Error(`Index de ventilateur invalide : attendu un entier de 0 à ${NB_FANS - 1}.`);
  }
  if (![cfg.from, cfg.to, cfg.step].every((v) => typeof v === 'number' && Number.isFinite(v))) {
    throw new Error('from/to/step doivent être des nombres.');
  }
  if (cfg.from < 0 || cfg.from > 100 || cfg.to < 0 || cfg.to > 100) {
    throw new Error('from et to doivent être compris entre 0 et 100 (%).');
  }
  if (cfg.step <= 0 || cfg.step > 100) {
    throw new Error('step doit être compris entre 1 et 100 (%), strictement positif.');
  }
  if (!Number.isFinite(cfg.dwellSec) || cfg.dwellSec < 1 || cfg.dwellSec > MAX_DWELL_SEC) {
    throw new Error(`dwellSec doit être compris entre 1 et ${MAX_DWELL_SEC} secondes.`);
  }
  const nbSteps = Math.floor(Math.abs(cfg.to - cfg.from) / cfg.step) + 1;
  if (nbSteps > MAX_STEPS) {
    throw new Error(`Trop de paliers (${nbSteps}) : maximum ${MAX_STEPS}. Augmentez step.`);
  }
  if (nbSteps * cfg.dwellSec > MAX_TOTAL_SEC) {
    throw new Error('Expérience trop longue : maximum 24 h au total (paliers x durée).');
  }
}

// Démarre une expérience. Lève une erreur si une expé tourne déjà ou si cfg est invalide.
function start(cfg) {
  if (state.running) {
    throw new Error("Une expérience est déjà en cours, stoppez-la avant d'en démarrer une autre.");
  }
  validateConfig(cfg);

  const expId = `exp-${Date.now()}`;
  state = {
    ...initialState(),
    running: true,
    id: expId,
    cfg,
    startedAt: new Date().toISOString(),
  };

  runLoop(cfg, expId).catch((err) => {
    console.error(`[experiment] échec de la boucle : ${err.message}`);
    if (state.id === expId) finish();
  });

  return status();
}

// Stoppe l'expérience en cours (sans effet si aucune expé ne tourne).
function stop() {
  if (!state.running) return status();
  state.cancelled = true;
  finish();
  return status();
}

// État courant + progression, pour l'API et pour le marquage des échantillons télémétrie.
function status() {
  // Progression estimée au temps écoulé (paliers x durée) : champs lus par l'interface.
  let progressPct = null;
  let etaSec = null;
  if (state.running && state.cfg && state.totalSteps > 0) {
    const totalSec = state.totalSteps * state.cfg.dwellSec;
    const elapsedSec = Math.max(0, (Date.now() - Date.parse(state.startedAt)) / 1000);
    progressPct = Math.min(100, Math.round((elapsedSec / totalSec) * 100));
    etaSec = Math.max(0, Math.round(totalSec - elapsedSec));
  }
  return {
    progressPct,
    etaSec,
    currentPct: state.currentStep ? state.currentStep.duty : null,
    running: state.running,
    id: state.id,
    cfg: state.cfg,
    currentStep: state.currentStep,
    stepIndex: state.stepIndex,
    totalSteps: state.totalSteps,
    startedAt: state.startedAt,
    espErrors: state.espErrors,
    lastError: state.lastError,
  };
}

module.exports = { start, stop, status, NB_FANS, MAX_STEPS, MAX_DWELL_SEC };
