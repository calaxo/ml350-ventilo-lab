'use strict';

// Client HTTP vers l'ESP32 de ventilation. Ne fait jamais planter l'appelant :
// getStatus() renvoie null en cas d'échec, setFan/setAll lèvent une erreur explicite.

const { fetch } = require('undici');
const config = require('./config');

const TIMEOUT_MS = 3000;

function timeoutSignal() {
  return AbortSignal.timeout(TIMEOUT_MS);
}

// Récupère l'état courant de tous les ventilateurs de l'ESP32.
// Renvoie null si l'ESP est injoignable ou répond en erreur.
async function getStatus() {
  try {
    const res = await fetch(`${config.espUrl}/api/status`, { signal: timeoutSignal() });
    if (!res.ok) {
      console.error(`[esp] GET /api/status -> HTTP ${res.status}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.error(`[esp] getStatus() injoignable : ${err.message}`);
    return null;
  }
}

// Règle le ventilateur d'index i (0-based) sur pct% (0-100). Renvoie le status complet.
async function setFan(i, pct) {
  return setRaw(String(i), pct);
}

// Règle tous les ventilateurs sur pct% (0-100). Renvoie le status complet.
async function setAll(pct) {
  return setRaw('all', pct);
}

async function setRaw(iParam, pct) {
  const url = `${config.espUrl}/api/set?i=${encodeURIComponent(iParam)}&pct=${encodeURIComponent(pct)}`;
  try {
    const res = await fetch(url, { signal: timeoutSignal() });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    throw new Error(`ESP32 injoignable (set i=${iParam} pct=${pct}) : ${err.message}`);
  }
}

module.exports = { getStatus, setFan, setAll };
