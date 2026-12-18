import { useEffect, useState, useCallback } from "react";
import FanControl from "@components/FanControl";
import api from "@/lib/api";
import { FAN_COLORS } from "@/lib/fanColors";

const FAN_NAMES = ["FAN1", "FAN2", "FAN3", "FAN4"];
const STATUS_POLL_MS = 2000;
const EXPERIMENT_POLL_MS = 1500;

const emptyForm = {
  fans: "all", // "all" ou tableau d'index sélectionnés
  from: 20,
  to: 100,
  step: 10,
  dwellSec: 20,
  others: "off", // "off" | "keep"
};

export default function Experiments() {
  const [fans, setFans] = useState([]);
  const [statusError, setStatusError] = useState(null);

  const [form, setForm] = useState(emptyForm);
  const [selectedFans, setSelectedFans] = useState(new Set([0, 1, 2, 3]));

  const [experiment, setExperiment] = useState(null);
  const [experimentError, setExperimentError] = useState(null);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [manualBusy, setManualBusy] = useState(null); // index du ventilo en cours d'envoi

  const refreshStatus = useCallback(async () => {
    const res = await api.status();
    if (res.ok) {
      setFans(res.data?.fans || []);
      setStatusError(null);
    } else {
      setStatusError(res.error);
    }
  }, []);

  const refreshExperiment = useCallback(async () => {
    const res = await api.experimentStatus();
    if (res.ok) {
      setExperiment(res.data);
      setExperimentError(null);
    } else {
      setExperimentError(res.error);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
    const t = setInterval(refreshStatus, STATUS_POLL_MS);
    return () => clearInterval(t);
  }, [refreshStatus]);

  useEffect(() => {
    refreshExperiment();
    const t = setInterval(refreshExperiment, EXPERIMENT_POLL_MS);
    return () => clearInterval(t);
  }, [refreshExperiment]);

  const isRunning = Boolean(experiment?.running);

  async function handleManualChange(i, pct) {
    setManualBusy(i);
    const res = await api.setFan(i, pct);
    setManualBusy(null);
    if (res.ok) {
      // Rafraîchit immédiatement pour refléter la nouvelle consigne/RPM.
      refreshStatus();
    } else {
      setStatusError(res.error);
    }
  }

  function toggleFanSelection(i) {
    setSelectedFans((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }

  async function handleStart(e) {
    e.preventDefault();
    setStarting(true);
    setExperimentError(null);
    const payload = {
      fans: form.fans === "all" ? "all" : Array.from(selectedFans).sort((a, b) => a - b),
      from: Number(form.from),
      to: Number(form.to),
      step: Number(form.step),
      dwellSec: Number(form.dwellSec),
      others: form.others,
    };
    const res = await api.experimentStart(payload);
    setStarting(false);
    if (res.ok) {
      setExperiment(res.data);
    } else {
      setExperimentError(res.error);
    }
  }

  async function handleStop() {
    setStopping(true);
    const res = await api.experimentStop();
    setStopping(false);
    if (res.ok) {
      setExperiment(res.data);
    } else {
      setExperimentError(res.error);
    }
  }

  const progressPct = typeof experiment?.progressPct === "number" ? Math.max(0, Math.min(100, experiment.progressPct)) : null;

  return (
    <div className="page">
      <div className="section-title-row">
        <h1>Expériences</h1>
        {statusError && (
          <span className="badge error">
            <span className="badge-dot" />
            ESP injoignable : {statusError}
          </span>
        )}
      </div>

      <div>
        <h2>Contrôle manuel</h2>
        <div className="grid grid-stats">
          {FAN_NAMES.map((name, i) => {
            const f = fans.find((x) => x.i === i);
            return (
              <FanControl
                key={name}
                name={name}
                color={FAN_COLORS[i]}
                rpm={f?.rpm ?? null}
                duty={f?.duty ?? null}
                pct={f?.duty ?? 0}
                disabled={isRunning || manualBusy === i}
                onChange={(pct) => handleManualChange(i, pct)}
              />
            );
          })}
        </div>
        {isRunning && <p className="muted">Contrôle manuel désactivé pendant un balayage automatique.</p>}
      </div>

      <div className="card">
        <h2>Balayage automatique</h2>

        <form className="form-row" onSubmit={handleStart} style={{ marginBottom: "1rem" }}>
          <div className="field" style={{ minWidth: 200 }}>
            <label>Ventilo(s)</label>
            <select
              value={form.fans}
              onChange={(e) => setForm((f) => ({ ...f, fans: e.target.value }))}
              disabled={isRunning}
            >
              <option value="all">Tous</option>
              <option value="select">Sélection...</option>
            </select>
            {form.fans === "select" && (
              <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", marginTop: "0.4rem" }}>
                {FAN_NAMES.map((name, i) => (
                  <label key={name} style={{ display: "flex", alignItems: "center", gap: "0.3em", fontSize: "0.85rem" }}>
                    <input
                      type="checkbox"
                      checked={selectedFans.has(i)}
                      disabled={isRunning}
                      onChange={() => toggleFanSelection(i)}
                    />
                    {name}
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="field">
            <label>De (%)</label>
            <input type="number" min={0} max={100} value={form.from} disabled={isRunning} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))} />
          </div>
          <div className="field">
            <label>À (%)</label>
            <input type="number" min={0} max={100} value={form.to} disabled={isRunning} onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))} />
          </div>
          <div className="field">
            <label>Pas (%)</label>
            <input type="number" min={1} max={100} value={form.step} disabled={isRunning} onChange={(e) => setForm((f) => ({ ...f, step: e.target.value }))} />
          </div>
          <div className="field">
            <label>Palier (s)</label>
            <input type="number" min={1} value={form.dwellSec} disabled={isRunning} onChange={(e) => setForm((f) => ({ ...f, dwellSec: e.target.value }))} />
          </div>
          <div className="field">
            <label>Autres ventilos</label>
            <select value={form.others} disabled={isRunning} onChange={(e) => setForm((f) => ({ ...f, others: e.target.value }))}>
              <option value="off">Éteints</option>
              <option value="keep">Consigne actuelle</option>
            </select>
          </div>

          <div className="field">
            <button type="submit" className="primary" disabled={isRunning || starting}>
              {starting ? "Démarrage..." : "Démarrer"}
            </button>
          </div>
          <div className="field">
            <button type="button" className="danger" disabled={!isRunning || stopping} onClick={handleStop}>
              {stopping ? "Arrêt..." : "Stop"}
            </button>
          </div>
        </form>

        {experimentError && <p className="muted">Erreur expérience : {experimentError}</p>}

        {experiment ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <div className="section-title-row">
              <span className={`badge ${isRunning ? "ok" : ""}`}>
                <span className="badge-dot" />
                {isRunning ? "balayage en cours" : "inactif"}
              </span>
              {isRunning && (
                <span className="muted" style={{ fontSize: "0.85rem" }}>
                  {typeof experiment.currentPct === "number" ? `consigne actuelle : ${experiment.currentPct}%` : ""}
                  {experiment.etaSec ? ` · reste ~${Math.round(experiment.etaSec)}s` : ""}
                </span>
              )}
            </div>
            {progressPct !== null && (
              <div className="progress-bar">
                <div className="progress-bar-fill" style={{ width: `${progressPct}%` }} />
              </div>
            )}
            {experiment.espErrors > 0 && (
              <p style={{ color: "var(--danger, #d33)", fontSize: "0.85rem" }}>
                Attention : {experiment.espErrors} ordre(s) refusé(s) par l'ESP, les mesures de cette expérience
                peuvent être fausses. Dernière erreur : {experiment.lastError}
              </p>
            )}
          </div>
        ) : (
          <p className="muted">Aucune expérience en cours.</p>
        )}
      </div>
    </div>
  );
}
