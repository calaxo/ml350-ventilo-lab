// Normalisation des échantillons de télémétrie (flux SSE /api/stream ou
// historique /api/telemetry) vers des tableaux "plats" exploitables par
// recharts : [{ t, <clé série>: valeur, ... }, ...].
//
// Forme attendue d'un échantillon (voir BACK, à consommer telle quelle) :
// {
//   t: <ms epoch>,
//   fans: [{ i, name, rpm, duty }, ...],
//   espOk: bool,
//   ilo: { ok, cpuTemps: [{label, c}], oemFans: [{label, pct}], powerW } | null
// }
//
// Toutes les fonctions sont défensives : un champ manquant ou un échantillon
// mal formé ne casse jamais le rendu, la série correspondante est simplement absente.

export function flattenFanRpm(samples) {
  return (samples || []).map((s) => {
    const row = { t: s?.t };
    (s?.fans || []).forEach((f) => {
      row[`fan${f.i}`] = typeof f.rpm === "number" ? f.rpm : null;
    });
    return row;
  });
}

export function flattenFanDuty(samples) {
  return (samples || []).map((s) => {
    const row = { t: s?.t };
    (s?.fans || []).forEach((f) => {
      row[`fan${f.i}`] = typeof f.duty === "number" ? f.duty : null;
    });
    return row;
  });
}

export function flattenCpuTemps(samples) {
  return (samples || []).map((s) => {
    const row = { t: s?.t };
    (s?.ilo?.cpuTemps || []).forEach((c, idx) => {
      row[`cpu${idx}`] = typeof c.c === "number" ? c.c : null;
    });
    return row;
  });
}

export function flattenOemFans(samples) {
  return (samples || []).map((s) => {
    const row = { t: s?.t };
    (s?.ilo?.oemFans || []).forEach((f, idx) => {
      row[`oem${idx}`] = typeof f.pct === "number" ? f.pct : null;
    });
    return row;
  });
}

export function flattenPower(samples) {
  return (samples || []).map((s) => ({
    t: s?.t,
    power: typeof s?.ilo?.powerW === "number" ? s.ilo.powerW : null,
  }));
}

// Labels dynamiques (nombre de sondes CPU / ventilos OEM inconnu à l'avance) :
// on prend les labels du dernier échantillon disposant d'un bloc iLO valide.
export function latestLabels(samples, path) {
  for (let i = (samples || []).length - 1; i >= 0; i -= 1) {
    const arr = path === "cpuTemps" ? samples[i]?.ilo?.cpuTemps : samples[i]?.ilo?.oemFans;
    if (Array.isArray(arr) && arr.length) return arr.map((x) => x.label);
  }
  return [];
}
