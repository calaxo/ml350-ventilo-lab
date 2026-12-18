# ml350-ventilo-lab

*English summary: a small web app and HTTP backend to drive and monitor extra fans added to an HP ProLiant ML350 Gen9 (controlled through an ESP32 PWM controller) and to correlate them with CPU temperatures, OEM fan speeds and power draw read from the server's iLO 4 over Redfish. React front end, Express + SQLite back end, one Docker image. Hobby project, MIT licensed, no warranty. Changing server cooling can overheat your hardware, and the iLO must never be exposed to the Internet.*

Banc d'expérimentation pour la ventilation d'un **HP ProLiant ML350 Gen9**.

> **État du projet : en cours de mise au point.**
>
> - **Marche, sur la machine de l'auteur uniquement** : suivi de l'ESP32, courbes, enregistrement SQLite, réglage des ventilateurs, balayages. Rien n'a été essayé sur un autre matériel ni une autre version d'iLO.
> - **Corrigé récemment, vérifié seulement par des tests automatiques avec des doublures** (l'ESP, la base et l'iLO sont simulés) : choix « Tous » des expériences, validation et plafonds des entrées de l'API, `/api/set` passé en POST, progression des expériences, lecture des ventilateurs d'origine de l'iLO 4 (`CurrentReading`). **Ces corrections n'ont pas été revérifiées sur le vrai serveur, le vrai ESP32 ni le vrai iLO.**
> - **Pas vérifié** : l'interface React (aucun test), la construction de l'image Docker, le workflow GitHub (jamais lancé, aucune image publiée), le démarrage complet du conteneur après ces corrections.
> - **Absent** : le firmware de l'ESP32, l'authentification de l'API, tout arrêt automatique en cas de température élevée (les ventilateurs d'origine restent les seuls garde-fous).
>
> - **Montage de l'auteur** : les 4 ventilateurs d'origine du serveur sont conservés et restent pilotés par l'iLO ; ce projet ne commande que 4 ventilateurs **ajoutés** sur les dissipateurs. Il n'est pas fait pour remplacer la ventilation d'origine : sans elle, rien ici ne protège le serveur si le programme s'arrête.
> - **Plafonds des expériences** (choisis arbitrairement, modifiables dans le code) : 200 paliers, 24 h au total, 1 à 3600 s par palier.
>
> Les tests se lancent avec `npm ci --prefix BACK --ignore-scripts && npm test`.

## À quoi ça sert

Le projet pilote des ventilateurs supplémentaires (des Noctua posés devant les dissipateurs des processeurs), commandés par un **ESP32**, et les compare aux mesures de l'**iLO 4** du serveur (températures des processeurs, vitesse des ventilateurs d'origine, puissance consommée). La question posée : quand les ventilateurs ajoutés soufflent, la température baisse-t-elle assez pour que les ventilateurs d'origine ralentissent ?

L'application permet de :

- régler la vitesse (PWM, 0 à 100 %) de chaque ventilateur ajouté et lire son régime ;
- enregistrer toutes les `POLL_INTERVAL` secondes (5 par défaut) l'état de l'ESP et de l'iLO dans une base SQLite ;
- voir les courbes en direct dans le navigateur et exporter les données en JSONL ;
- lancer des **expériences** : balayage automatique d'un ou plusieurs ventilateurs de `from` % à `to` % par pas, avec une durée par palier.

## Matériel concerné

Écrit pour ce matériel précis, rien n'a été testé ailleurs :

- un serveur **HP ProLiant ML350 Gen9** avec son **iLO 4** (API Redfish `/redfish/v1/Chassis/1/Thermal` et `/Power`) ;
- un **ESP32** relié à **4 ventilateurs PWM** (le nombre de 4 est écrit en dur dans `BACK/lib/experiment.js`).

**Le firmware de l'ESP32 n'est pas dans ce dépôt.** Le backend attend seulement que l'ESP réponde en HTTP à :

- `GET /api/status` : `{ "fans": [ { "i": 0, "name": "...", "rpm": 1440, "duty": 60 }, ... ] }`
- `GET /api/set?i=<index|all>&pct=<0-100>` : règle un ventilateur (ou tous) et renvoie le même état.

Tout autre contrôleur qui parle ce petit protocole peut convenir. L'iLO est **facultatif** : sans `ILO_HOST`, seules les données de l'ESP sont suivies.

## Avertissements de sécurité (à lire avant d'installer)

- **Risque pour le matériel.** Baisser ou couper des ventilateurs peut faire surchauffer un serveur. Les ventilateurs d'origine ne sont pas pilotés par ce projet et continuent de compenser, mais ne lancez pas d'expérience sans surveiller les températures, surtout dans une pièce chaude. Le logiciel est fourni sans garantie (voir `LICENSE`).
- **Aucune authentification sur l'API.** Quiconque joint le port du backend peut régler les ventilateurs, lancer une expérience et télécharger l'historique. À n'utiliser que sur un réseau local de confiance, ou derrière un proxy inverse avec authentification. Ne publiez jamais ce port sur Internet.
- **Ne jamais exposer l'iLO sur Internet.** Placez-le sur un réseau de gestion isolé. Créez dans l'iLO un compte **en lecture seule** pour cette application : elle ne fait que des lectures.
- Les identifiants de l'iLO se mettent dans `.env` (ignoré par git), jamais dans le code ni dans le `docker-compose.yml`.
- `ILO_INSECURE=true` (défaut) désactive la vérification du certificat de l'iLO, qui est auto-signé d'origine. Passez à `false` si vous avez installé un vrai certificat.

## Installation avec Docker

**Aucune image toute faite n'est publiée pour l'instant** : on construit l'image soi-même (Node 22 recommandé). Le front doit être compilé avant, car l'image embarque `BACK/assets/`.

```bash
cp .env.example .env        # puis éditer .env (ESP_URL, ILO_HOST, ILO_USER, ILO_PASSWORD)
npm ci && npm run build     # compile le front dans BACK/assets/
docker compose build
docker compose up -d
```

Par défaut le port n'est lié qu'à `127.0.0.1` (l'API n'a pas d'authentification) : l'interface est sur `http://127.0.0.1:8890`. Pour l'ouvrir au réseau local, modifier la ligne `ports` de `docker-compose.yml` (le commentaire explique comment), en gardant en tête l'avertissement de sécurité ci-dessus.

Le workflow GitHub `.github/workflows/build.yml` sait construire et publier une image sur `ghcr.io` ; il ne se lance que sur une étiquette de version (`v*`) ou à la main, et n'a pas encore été utilisé. S'il l'est un jour, remplacer `build:` par `image:` dans `docker-compose.yml` (indiqué en commentaire). Les données sont dans le volume Docker `ventilo_data` (base `telemetry.db`).

## Configuration

Toute la configuration passe par des variables d'environnement (modèle : `.env.example`).

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `5500` | Port HTTP du serveur (front + API) |
| `ESP_URL` | `http://192.168.4.1` | Adresse de l'ESP32. Le défaut est l'adresse du point d'accès de repli de l'ESP32 ; en usage normal, mettre l'adresse de l'ESP sur votre réseau |
| `POLL_INTERVAL` | `5` | Intervalle de collecte, en secondes |
| `DATA_DIR` | `/data` | Dossier de la base SQLite |
| `MAX_DB_MB` | `9500` | Taille maximale de la base, en Mo ; au-delà, les plus vieux échantillons sont purgés |
| `ILO_HOST` | *(vide)* | Adresse de l'iLO ; vide = iLO désactivé |
| `ILO_USER`, `ILO_PASSWORD` | *(vides)* | Identifiants de l'iLO |
| `ILO_INSECURE` | `true` | Ignore la vérification TLS de l'iLO |

L'API HTTP du backend est décrite dans [`BACK/README.md`](BACK/README.md).

## Développement

```bash
# Front (rechargement à chaud, proxy de /api vers le backend sur le port 5500)
npm install && npm run dev

# Backend (dans un autre terminal ; les variables se passent dans l'environnement)
cd BACK && npm install && DATA_DIR=./data ESP_URL=http://192.0.2.10 node server.js
```

`npm run build` compile le front dans `BACK/assets/`, que le backend sert ensuite. L'image Docker (`BACK/Dockerfile`) embarque le backend et ce front compilé.

Structure :

| Chemin | Rôle |
|--------|------|
| `src/` | front React (pages routées automatiquement par `vite-plugin-pages`) |
| `BACK/` | backend Express et `Dockerfile` |
| `BACK/lib/` | accès ESP, accès iLO, télémétrie, expériences, stockage |
| `docker-compose.yml` | exemple de déploiement |

## Limites connues

- **Ventilateurs d'origine (iLO 4).** Ils étaient affichés vides parce que l'iLO 4 donne leur vitesse dans `CurrentReading` (en pourcentage) et non `Reading`. Le code lit maintenant `CurrentReading` avec repli sur `Reading`, mais ce correctif n'est testé qu'avec une réponse simulée, pas sur un vrai iLO.
- Seul le ML350 Gen9 avec iLO 4 a servi de référence. Les autres serveurs ou versions d'iLO ne sont pas testés.
- Le nombre de ventilateurs pilotables (4) est écrit en dur dans le moteur d'expériences.
- Le firmware de l'ESP32 n'est pas fourni (voir plus haut).
- Peu de tests : seulement ceux du serveur (`npm test`), sans test de l'interface ni de l'ESP réel.
- Pas d'arrêt de sécurité : une expérience qui coupe les autres ventilateurs ne s'interrompt pas si la température monte, et les ventilateurs restent à la dernière consigne à l'arrêt.
- Limites des expériences : 0 à 100 %, au plus 200 paliers de 1 à 3600 s, 24 h au total.
- **Pas de blocage des réglages manuels pendant une expérience.** Seule l'interface grise les curseurs ; l'API accepte un ordre manuel (par exemple avec `curl`) qui entre en conflit avec le balayage, et un nouvel ordre manuel n'arrête pas l'expérience.
- **`others: "off"`** (choix par défaut de l'interface) met à 0 % les ventilateurs non ciblés à chaque palier. C'est un défaut risqué pour la température : choisissez « garder » si vous n'êtes pas sûr.
- **Ordre refusé par l'ESP pendant une expérience.** L'expérience continue ; l'état renvoyé par `/api/experiment` (`espErrors`, `lastError`) et un message dans l'interface le signalent, mais les échantillons stockés ne portent pas cette information. Les mesures d'une expérience affichant des erreurs sont à écarter.
- **Arrêt d'une expérience** : l'ordre en cours d'envoi à l'ESP n'est pas interrompu et un palier peut finir d'être envoyé juste après « Stop » ; un redémarrage du conteneur en plein balayage perd l'état de l'expérience et laisse les ventilateurs à leur dernière consigne.
- **Progression et durée restante** : estimées au temps écoulé, sans compter la durée des appels à l'ESP ; elles dérivent légèrement.
- **Interface** : après un réglage, la consigne affichée vient du dernier échantillon (jusqu'à `POLL_INTERVAL` secondes de retard). Si l'ESP est injoignable, les curseurs retombent à 0 % sans que les ventilateurs soient réellement à 0. Les ventilateurs d'origine sont affichés en % ou en tr/min selon l'unité donnée par l'iLO, mais le graphique « Vitesse ventilos OEM » est toujours étiqueté en %.
- **`PORT` dans `.env`** n'a aucun effet avec Docker : `docker-compose.yml` fixe `PORT=5500` dans le conteneur ; le port de l'hôte (8890) se change dans le fichier compose.
- **Export** (`/api/export`) : lecture synchrone de la base ; sur une grosse base, le serveur ne répond plus aux autres requêtes pendant l'export. Le serveur ne contrôle pas l'en-tête `Host` (attaque par « DNS rebinding » possible depuis un navigateur sur la machine) et `POST /api/experiment/stop` n'exige pas de type de contenu : gardez le port sur un réseau de confiance.
- `ILO_INSECURE` vaut `true` par défaut (certificat auto-signé de l'iLO) : passez-le à `false` si votre iLO a un certificat valide.
- Le workflow d'image (`.github/workflows/build.yml`) ne se lance que sur une étiquette `v*` ou à la main ; il n'a jamais tourné, aucune image n'existe encore.

## Licence

[MIT](LICENSE). Projet amateur, sans lien avec HPE ni Noctua ; les noms de produits appartiennent à leurs propriétaires.
