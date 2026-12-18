'use strict';

// Backend Express : sert le front React buildé (BACK/assets) en statique,
// expose l'API de pilotage ESP32 / collecte iLO / expériences, et fait le
// fallback SPA vers index.html pour toute route non-API.

const path = require('path');
const express = require('express');

const config = require('./lib/config');
const esp = require('./lib/esp');
const store = require('./lib/store');
const telemetry = require('./lib/telemetry');
const experiment = require('./lib/experiment');

const app = express();
const ASSETS_DIR = path.join(__dirname, 'assets');

app.use(express.json());

// Convertit en nombre sans accepter null, true, "" ou les tableaux (NaN dans ces cas).
function toNum(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') return Number(v);
  return NaN;
}

// Front buildé (Vite) servi en statique.
app.use(express.static(ASSETS_DIR));

// --- API ------------------------------------------------------------------

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

// Snapshot live : dernier échantillon connu (esp + ilo).
app.get('/api/status', (req, res) => {
  const latest = store.getLatest();
  res.json(latest || { t: null, ms: Date.now(), esp: null, ilo: null, exp: null });
});

// État brut des ventilateurs, lu directement sur l'ESP (pas depuis le cache).
app.get('/api/fans', async (req, res) => {
  const status = await esp.getStatus();
  if (!status) return res.status(502).json({ error: 'ESP32 injoignable' });
  res.json(status);
});

// Règle un ventilateur précis. Body JSON : { pct }.
app.post('/api/fans/:i', async (req, res) => {
  const i = Number(req.params.i);
  const pct = toNum(req.body && req.body.pct);

  if (!Number.isInteger(i) || i < 0 || i >= experiment.NB_FANS) {
    return res.status(400).json({ error: `Index de ventilateur invalide (0 à ${experiment.NB_FANS - 1})` });
  }
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    return res.status(400).json({ error: 'pct doit être un nombre entre 0 et 100' });
  }

  try {
    res.json(await esp.setFan(i, pct));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// Règle tous les ventilateurs. Body JSON : { pct }.
app.post('/api/fans', async (req, res) => {
  const pct = toNum(req.body && req.body.pct);

  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    return res.status(400).json({ error: 'pct doit être un nombre entre 0 et 100' });
  }

  try {
    res.json(await esp.setAll(pct));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// Compat : équivalent de l'API native de l'ESP, mais en POST (une action ne passe
// jamais par GET). Body JSON : { i: 0..3 | "all", pct }.
app.post('/api/set', async (req, res) => {
  const { i, pct } = req.body || {};
  const pctNum = toNum(pct);

  if (i === undefined || pct === undefined) {
    return res.status(400).json({ error: 'Champs i et pct requis (body JSON)' });
  }
  if (!Number.isFinite(pctNum) || pctNum < 0 || pctNum > 100) {
    return res.status(400).json({ error: 'pct doit être un nombre entre 0 et 100' });
  }

  const iNum = toNum(i);
  if (i !== 'all' && (!Number.isInteger(iNum) || iNum < 0 || iNum >= experiment.NB_FANS)) {
    return res.status(400).json({ error: `i doit valoir "all" ou un entier de 0 à ${experiment.NB_FANS - 1}` });
  }

  try {
    const status = i === 'all' ? await esp.setAll(pctNum) : await esp.setFan(iNum, pctNum);
    res.json(status);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// N derniers échantillons du ring buffer (tous si `limit` omis).
app.get('/api/telemetry', (req, res) => {
  res.json(store.getLast(req.query.limit));
});

// Flux SSE : pousse chaque nouvel échantillon dès qu'il est collecté.
app.get('/api/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write('\n');

  const onSample = (sample) => {
    res.write(`data: ${JSON.stringify(sample)}\n\n`);
  };
  telemetry.emitter.on('sample', onSample);

  // Ping périodique pour éviter les coupures de proxy/reverse-proxy inactifs.
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    telemetry.emitter.removeListener('sample', onSample);
  });
});

// Démarre une expérience de balayage. Body JSON :
// { fans:[i...], from, to, step, dwellSec, others: "off"|"keep" }
app.post('/api/experiment/start', (req, res) => {
  try {
    const body = req.body || {};
    if (body.others !== undefined && body.others !== 'off' && body.others !== 'keep') {
      return res.status(400).json({ error: 'others doit valoir "off" ou "keep".' });
    }
    const cfg = {
      // "all" (envoyé par l'interface) = tous les ventilateurs.
      fans: body.fans === 'all'
        ? Array.from({ length: experiment.NB_FANS }, (_, i) => i)
        : Array.isArray(body.fans) ? body.fans.map(Number) : [],
      from: toNum(body.from),
      to: toNum(body.to),
      step: toNum(body.step),
      dwellSec: toNum(body.dwellSec),
      others: body.others === undefined ? 'keep' : body.others,
    };
    res.json(experiment.start(cfg));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Stoppe l'expérience en cours.
app.post('/api/experiment/stop', (req, res) => {
  res.json(experiment.stop());
});

// État + progression de l'expérience.
app.get('/api/experiment', (req, res) => {
  res.json(experiment.status());
});

// Export streaming en JSONL, filtrable par ?date=YYYYMMDD et/ou ?exp=<id>.
app.get('/api/export', (req, res) => {
  const { date, exp } = req.query;
  const name = `telemetry${date ? `-${date}` : ''}${exp ? `-${exp}` : ''}.jsonl`;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  try {
    for (const line of store.iterateForExport({ date, expId: exp })) {
      res.write(line + '\n');
    }
    res.end();
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ error: err.message });
    else res.end();
  }
});

// 404 générique pour toute route /api/* non gérée ci-dessus.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Route API inconnue' });
});

// --- Fallback SPA -----------------------------------------------------------
// Toute route non-API renvoie index.html (le routing est géré côté React).
app.use((req, res) => {
  res.sendFile(path.join(ASSETS_DIR, 'index.html'), (err) => {
    if (err) res.status(404).send('Front non buildé (assets/index.html introuvable)');
  });
});

// Gestionnaire d'erreurs générique : ne jamais laisser crasher le process.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(`[server] erreur non gérée : ${err.stack || err}`);
  if (!res.headersSent) res.status(500).json({ error: 'Erreur interne du serveur' });
});

// --- Démarrage ---------------------------------------------------------------

// Le serveur ne démarre que lancé directement (node server.js) : les tests
// importent `app` sans ouvrir de port ni lancer la collecte.
if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`[server] ML350 Ventilo Lab backend démarré sur le port ${config.port}`);
    console.log(`[server] ESP_URL=${config.espUrl} | iLO=${config.ilo.host || 'désactivé'}`);
    telemetry.start();
  });

  // Filets de sécurité : logger sans jamais planter le process.
  process.on('unhandledRejection', (reason) => {
    console.error('[server] unhandledRejection :', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[server] uncaughtException :', err);
  });
}

module.exports = app;
