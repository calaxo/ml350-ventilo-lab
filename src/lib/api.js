// Petit helper fetch JSON, même origine (le front est servi par le backend Express).
// Ne lève jamais d'exception non gérée : renvoie toujours { ok, data, error }.

const DEFAULT_TIMEOUT_MS = 8000;

async function request(path, { method = "GET", body, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    clearTimeout(timer);

    let data = null;
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!res.ok) {
      return { ok: false, data, error: `HTTP ${res.status}${data?.error ? ` - ${data.error}` : ""}` };
    }
    return { ok: true, data, error: null };
  } catch (err) {
    clearTimeout(timer);
    const msg = err?.name === "AbortError" ? "Délai dépassé (serveur injoignable)" : err?.message || "Erreur réseau";
    return { ok: false, data: null, error: msg };
  }
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: "GET" }),
  post: (path, body, opts) => request(path, { ...opts, method: "POST", body }),

  // Endpoints connus du backend (voir CLAUDE.md / BACK/README.md).
  status: () => request("/api/status"),
  setFan: (i, pct) => request(`/api/fans/${i}`, { method: "POST", body: { pct } }),
  telemetry: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/api/telemetry${qs ? `?${qs}` : ""}`);
  },
  exportUrl: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return `/api/export${qs ? `?${qs}` : ""}`;
  },
  experimentStatus: () => request("/api/experiment"),
  experimentStart: (payload) => request("/api/experiment/start", { method: "POST", body: payload }),
  experimentStop: () => request("/api/experiment/stop", { method: "POST" }),
};

export default api;
