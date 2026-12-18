'use strict';

// Client Redfish minimal pour l'iLO du ML350. Entièrement optionnel : si
// ILO_HOST n'est pas configuré, isConfigured() renvoie false et getSnapshot()
// renvoie null sans jamais lever d'erreur.

const { fetch, Agent } = require('undici');
const config = require('./config');

const TIMEOUT_MS = 3000;

function isConfigured() {
  return Boolean(config.ilo.host);
}

function baseUrl() {
  const host = config.ilo.host.replace(/\/+$/, '');
  return /^https?:\/\//i.test(host) ? host : `https://${host}`;
}

function authHeader() {
  const token = Buffer.from(`${config.ilo.user}:${config.ilo.password}`).toString('base64');
  return `Basic ${token}`;
}

// Agent dédié, créé une seule fois, pour ignorer le certificat auto-signé de
// l'iLO quand ILO_INSECURE=true.
let insecureAgent = null;
function getDispatcher() {
  if (!config.ilo.insecure) return undefined;
  if (!insecureAgent) {
    insecureAgent = new Agent({ connect: { rejectUnauthorized: false } });
  }
  return insecureAgent;
}

async function redfishGet(path) {
  const res = await fetch(`${baseUrl()}${path}`, {
    headers: { Authorization: authHeader(), Accept: 'application/json' },
    dispatcher: getDispatcher(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} sur ${path}`);
  return res.json();
}

// Extrait températures + ventilos OEM d'une réponse Redfish /Chassis/1/Thermal.
// Sur l'iLO 4, la vitesse d'un ventilateur est dans `CurrentReading` (en %) ;
// `Reading` est utilisé par d'autres implémentations Redfish, d'où le repli.
function parseThermal(data) {
  const temps = (data.Temperatures || [])
    .filter((t) => t.ReadingCelsius !== null && t.ReadingCelsius !== undefined)
    .map((t) => ({ name: t.Name, celsius: t.ReadingCelsius }));

  const fans = (data.Fans || [])
    .map((f) => ({ name: f.Name, reading: f.CurrentReading ?? f.Reading, units: f.ReadingUnits || null }))
    .filter((f) => f.reading !== null && f.reading !== undefined);

  return { temps, fans };
}

// Températures + ventilos OEM, depuis /redfish/v1/Chassis/1/Thermal.
async function getThermal() {
  return parseThermal(await redfishGet('/redfish/v1/Chassis/1/Thermal'));
}

// Puissance consommée (W), depuis /redfish/v1/Chassis/1/Power. null si absente.
async function getPower() {
  const data = await redfishGet('/redfish/v1/Chassis/1/Power');
  const control = (data.PowerControl || [])[0];
  if (!control || control.PowerConsumedWatts === undefined) return null;
  return control.PowerConsumedWatts;
}

// Point d'entrée unique : {temps, fans, power}. null si non configuré ou injoignable
// (ne lève jamais d'erreur).
async function getSnapshot() {
  if (!isConfigured()) return null;
  try {
    const [thermal, power] = await Promise.all([getThermal(), getPower().catch(() => null)]);
    return { temps: thermal.temps, fans: thermal.fans, power };
  } catch (err) {
    console.error(`[ilo] injoignable : ${err.message}`);
    return null;
  }
}

module.exports = { isConfigured, getSnapshot, parseThermal };
