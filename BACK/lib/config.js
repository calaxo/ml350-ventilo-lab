'use strict';

// Configuration centralisée : lue depuis les variables d'environnement, avec
// des valeurs par défaut sensées pour le dev local.

module.exports = {
  port: parseInt(process.env.PORT, 10) || 5500,

  // URL de base de l'ESP32 de ventilation (sans slash final).
  // Défaut = adresse du point d'accès de repli de l'ESP32 (192.168.4.1). En
  // fonctionnement normal (mode STA), renseigner ESP_URL avec l'adresse de l'ESP
  // sur votre réseau (idéalement un bail DHCP statique pour qu'elle ne change pas).
  espUrl: (process.env.ESP_URL || 'http://192.168.4.1').replace(/\/+$/, ''),

  // Intervalle de collecte de la télémétrie, en secondes.
  pollIntervalSec: parseInt(process.env.POLL_INTERVAL, 10) || 5,

  // Dossier de persistance (base SQLite), monté en volume dans Docker.
  dataDir: process.env.DATA_DIR || '/data',

  // Plafond de taille de la base SQLite. Au-delà, les plus vieux échantillons
  // sont purgés (+ vacuum) pour ne jamais dépasser cette limite.
  // Défaut 9500 Mo (~9,3 Go) pour rester sous 10 Go.
  maxDbBytes: (parseInt(process.env.MAX_DB_MB, 10) || 9500) * 1024 * 1024,

  // iLO du ML350 (Redfish) — optionnel. ILO_HOST vide -> désactivé.
  ilo: {
    host: process.env.ILO_HOST || '',
    user: process.env.ILO_USER || '',
    password: process.env.ILO_PASSWORD || '',
    insecure: (process.env.ILO_INSECURE || 'true').toLowerCase() === 'true',
  },
};
