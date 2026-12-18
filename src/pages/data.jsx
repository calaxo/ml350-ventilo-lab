import { useCallback, useEffect, useState } from "react";
import api from "@/lib/api";
import { latestLabels } from "@/lib/telemetry";

const DEFAULT_LIMIT = 200;

function fmtTime(ms) {
  if (!ms) return "-";
  return new Date(ms).toLocaleString("fr-FR");
}

function fmt(v, digits = 0) {
  return typeof v === "number" ? v.toLocaleString("fr-FR", { maximumFractionDigits: digits }) : "n/a";
}

export default function DataPage() {
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [samples, setSamples] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await api.telemetry({ limit });
    setLoading(false);
    if (res.ok) {
      setSamples(Array.isArray(res.data) ? res.data : res.data?.samples || []);
      setError(null);
    } else {
      setError(res.error);
    }
  }, [limit]);

  useEffect(() => {
    load();
  }, [load]);

  const cpuLabels = latestLabels(samples, "cpuTemps");
  const oemLabels = latestLabels(samples, "oemFans");
  const rows = [...samples].reverse(); // le plus récent en premier

  return (
    <div className="page">
      <div className="section-title-row">
        <h1>Données</h1>
        <div className="form-row" style={{ alignItems: "center" }}>
          <div className="field">
            <label>Échantillons</label>
            <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              <option value={50}>50</option>
              <option value={200}>200</option>
              <option value={1000}>1000</option>
            </select>
          </div>
          <button onClick={load} disabled={loading}>
            {loading ? "..." : "Rafraîchir"}
          </button>
          <a href={api.exportUrl({ limit })} target="_blank" rel="noreferrer">
            <button type="button">Exporter (JSONL)</button>
          </a>
        </div>
      </div>

      {error && <div className="empty-state">Impossible de charger la télémétrie : {error}</div>}

      {!error && !rows.length && !loading && <div className="empty-state">Aucun échantillon disponible pour le moment.</div>}

      {rows.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Heure</th>
                <th>FAN1 rpm</th>
                <th>FAN2 rpm</th>
                <th>FAN3 rpm</th>
                <th>FAN4 rpm</th>
                {cpuLabels.map((l) => (
                  <th key={`cpu-${l}`}>{l} °C</th>
                ))}
                {oemLabels.map((l) => (
                  <th key={`oem-${l}`}>{l} %</th>
                ))}
                <th>Puissance (W)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s, idx) => {
                const fanByIndex = (i) => (s.fans || []).find((f) => f.i === i);
                return (
                  <tr key={s.t ?? idx}>
                    <td>{fmtTime(s.t)}</td>
                    {[0, 1, 2, 3].map((i) => (
                      <td key={i}>{fmt(fanByIndex(i)?.rpm)}</td>
                    ))}
                    {cpuLabels.map((l, i) => (
                      <td key={`c${i}`}>{fmt(s.ilo?.cpuTemps?.[i]?.c, 1)}</td>
                    ))}
                    {oemLabels.map((l, i) => (
                      <td key={`o${i}`}>{fmt(s.ilo?.oemFans?.[i]?.pct)}</td>
                    ))}
                    <td>{fmt(s.ilo?.powerW)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
