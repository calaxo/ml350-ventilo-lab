'use strict';

// Persistance de la télémétrie dans une base SQLite unique, posée dans DATA_DIR
// (monté en volume Docker -> survit à la recréation du conteneur).
//
// Garde-fou de taille : la base ne dépasse jamais config.maxDbBytes (défaut
// ~9,3 Go, sous la limite de 10 Go). Quand elle approche, on supprime par lots
// les échantillons les plus anciens puis on récupère l'espace (incremental_vacuum).

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('./config');

fs.mkdirSync(config.dataDir, { recursive: true });
const DB_PATH = path.join(config.dataDir, 'telemetry.db');

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');       // lectures concurrentes pendant l'écriture
db.pragma('synchronous = NORMAL');
db.pragma('auto_vacuum = INCREMENTAL'); // permet de rendre l'espace sans VACUUM complet

db.exec(`
  CREATE TABLE IF NOT EXISTS samples (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    t      INTEGER NOT NULL,           -- ms epoch
    exp_id TEXT,                       -- id d'expérience (ou NULL)
    data   TEXT NOT NULL               -- échantillon complet (JSON)
  );
  CREATE INDEX IF NOT EXISTS idx_samples_t   ON samples(t);
  CREATE INDEX IF NOT EXISTS idx_samples_exp ON samples(exp_id);
`);

const stmtInsert = db.prepare('INSERT INTO samples (t, exp_id, data) VALUES (?, ?, ?)');
const stmtLast = db.prepare('SELECT data FROM samples ORDER BY id DESC LIMIT ?');
const stmtLatest = db.prepare('SELECT data FROM samples ORDER BY id DESC LIMIT 1');
const stmtDeleteOldest = db.prepare(
  'DELETE FROM samples WHERE id IN (SELECT id FROM samples ORDER BY id ASC LIMIT ?)'
);

// --- Garde-fou de taille -----------------------------------------------------
const MAINT_EVERY = 200;          // maintenance tous les N inserts
const PRUNE_BATCH = 5000;         // lignes supprimées par lot
let sinceMaint = 0;

// Taille réelle sur disque = fichier .db + WAL + SHM.
function dbBytes() {
  let total = 0;
  for (const suffix of ['', '-wal', '-shm']) {
    try { total += fs.statSync(DB_PATH + suffix).size; } catch { /* absent */ }
  }
  return total;
}

function maintain() {
  try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch { /* ignore */ }
  if (dbBytes() <= config.maxDbBytes) return;

  // Purge les plus vieux jusqu'à repasser sous 90 % du plafond.
  const target = config.maxDbBytes * 0.9;
  let guard = 0;
  while (dbBytes() > target && guard < 1000) {
    const res = stmtDeleteOldest.run(PRUNE_BATCH);
    try { db.pragma('incremental_vacuum'); } catch { /* ignore */ }
    try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch { /* ignore */ }
    if (res.changes === 0) break; // plus rien à supprimer
    guard += 1;
  }
  console.warn(`[store] purge taille : base ramenée à ${(dbBytes() / 1e6).toFixed(0)} Mo`);
}

// --- API ---------------------------------------------------------------------

// Ajoute un échantillon. Ne lève jamais (le poller ne doit pas planter).
function append(sample) {
  try {
    stmtInsert.run(sample.t, sample.exp ? sample.exp.id : null, JSON.stringify(sample));
    if ((sinceMaint += 1) >= MAINT_EVERY) {
      sinceMaint = 0;
      maintain();
    }
  } catch (err) {
    console.error(`[store] insert échoué : ${err.message}`);
  }
}

// Les `limit` derniers échantillons, en ordre chronologique (défaut 2000, max 100000).
function getLast(limit) {
  const n = Number(limit);
  const lim = Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 2000;
  try {
    return stmtLast.all(lim).map((r) => JSON.parse(r.data)).reverse();
  } catch (err) {
    console.error(`[store] getLast échoué : ${err.message}`);
    return [];
  }
}

// Dernier échantillon connu, ou null.
function getLatest() {
  try {
    const row = stmtLatest.get();
    return row ? JSON.parse(row.data) : null;
  } catch {
    return null;
  }
}

// Itérateur pour l'export en streaming (JSONL), filtrable par date (YYYYMMDD)
// et/ou par id d'expérience. Renvoie des lignes JSON (string) prêtes à écrire.
function* iterateForExport({ date, expId } = {}) {
  const where = [];
  const params = [];
  if (expId) { where.push('exp_id = ?'); params.push(expId); }
  if (date && /^\d{8}$/.test(date)) {
    const y = Number(date.slice(0, 4));
    const m = Number(date.slice(4, 6)) - 1;
    const d = Number(date.slice(6, 8));
    const start = new Date(y, m, d).getTime();
    where.push('t >= ? AND t < ?');
    params.push(start, start + 24 * 3600 * 1000);
  }
  let sql = 'SELECT data FROM samples';
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY id ASC';
  for (const row of db.prepare(sql).iterate(...params)) {
    yield row.data;
  }
}

module.exports = { append, getLast, getLatest, iterateForExport };
