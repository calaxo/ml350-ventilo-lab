# BACK — API du backend Express

Backend Express : sert le front React buildé (`assets/`), pilote l'ESP32 de
ventilation en HTTP, collecte optionnellement les données iLO (Redfish) du
ML350, persiste la télémétrie dans une base SQLite (export en JSONL) et pilote des expériences de balayage
de duty cycle.

## Configuration (variables d'environnement)

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `5500` | Port HTTP du serveur (front + API) |
| `ESP_URL` | `http://192.168.4.1` | URL de base de l'ESP32 (défaut : point d'accès de repli de l'ESP32) |
| `POLL_INTERVAL` | `5` | Intervalle de collecte de la télémétrie (secondes) |
| `DATA_DIR` | `/data` | Dossier de persistance (base SQLite `telemetry.db`) |
| `MAX_DB_MB` | `9500` | Taille maximale de la base, en Mo (purge des plus vieux échantillons au-delà) |
| `ILO_HOST` | *(vide)* | Hôte iLO — vide = iLO désactivé |
| `ILO_USER` / `ILO_PASSWORD` | *(vide)* | Identifiants iLO |
| `ILO_INSECURE` | `true` | Ignore le certificat TLS auto-signé de l'iLO |

## Endpoints

| Méthode | Route | Body / Query | Description |
|---|---|---|---|
| GET | `/api/health` | — | `{ ok: true }` |
| GET | `/api/status` | — | Dernier échantillon connu : `{ t, fans, espOk, ilo, exp }` (`fans` : `[{i,name,rpm,duty}]`, `ilo` et `exp` valent `null` si absents). Si la base est vide : `{ t: null, ms: …, esp: null, ilo: null, exp: null }` |
| GET | `/api/fans` | — | État brut des ventilateurs, lu en direct sur l'ESP |
| POST | `/api/fans/:i` | `{ pct }` | Règle le ventilateur `i` (0-based) sur `pct`% |
| POST | `/api/fans` | `{ pct }` | Règle tous les ventilateurs sur `pct`% |
| POST | `/api/set` | `{ i, pct }` | Équivalent de l'API native de l'ESP (`i` : 0 à 3 ou `"all"`). Anciennement en GET : retiré, une action ne passe pas par GET |
| GET | `/api/telemetry` | `?limit=N` | N derniers échantillons (2000 par défaut, 100000 au maximum) |
| GET | `/api/stream` | — | Flux SSE : un événement `data:` par nouvel échantillon |
| POST | `/api/experiment/start` | `{ fans, from, to, step, dwellSec, others }` | Démarre un balayage |
| POST | `/api/experiment/stop` | — | Stoppe l'expérience en cours |
| GET | `/api/experiment` | — | État + progression de l'expérience (`progressPct`, `currentPct`, `etaSec`, `null` hors balayage ; `espErrors` et `lastError` : ordres refusés par l'ESP depuis le début de l'expérience) |
| GET | `/api/export` | `?date=YYYYMMDD` et/ou `?exp=<id>` | Télécharge le JSONL (tout, ou filtré par jour et/ou expérience) ; pas de `limit` |

`others` (dans `/api/experiment/start`) : `"off"` met tous les ventilateurs
non ciblés à 0% à chaque palier, `"keep"` (défaut) les laisse tels quels.

Toute route non-API renvoie `assets/index.html` (fallback SPA).

## Exemples curl

```bash
# Santé
curl http://localhost:5500/api/health

# Snapshot live
curl http://localhost:5500/api/status

# Régler le ventilo 0 à 60%
curl -X POST http://localhost:5500/api/fans/0 \
  -H "Content-Type: application/json" -d '{"pct":60}'

# Régler tous les ventilos à 30%
curl -X POST http://localhost:5500/api/fans \
  -H "Content-Type: application/json" -d '{"pct":30}'

# Compat (équivalent de l'API native de l'ESP)
curl -X POST http://localhost:5500/api/set \
  -H "Content-Type: application/json" -d '{"i":"all","pct":0}'

# 200 derniers échantillons
curl "http://localhost:5500/api/telemetry?limit=200"

# Flux live (SSE)
curl -N http://localhost:5500/api/stream

# Balayage du ventilo 0 de 20% à 100% par pas de 10, 30s par palier,
# les autres ventilos coupés pendant l'expérience
curl -X POST http://localhost:5500/api/experiment/start \
  -H "Content-Type: application/json" \
  -d '{"fans":[0],"from":20,"to":100,"step":10,"dwellSec":30,"others":"off"}'

# Stopper l'expérience
curl -X POST http://localhost:5500/api/experiment/stop

# Export du jour
curl -OJ "http://localhost:5500/api/export?date=20260711"
```

## Dev local

```bash
cd BACK
npm install
DATA_DIR=./data node server.js   # sans DATA_DIR, le serveur tente d'écrire dans /data
```

Le front (`npm run dev` à la racine) proxifie `/api` vers `http://localhost:5500`
(voir `vite.config.js`). En dev, `assets/` peut être vide tant que le front n'a
pas été buildé — seule l'API fonctionnera alors.
