import { useEffect, useState } from "react";
import StatTile from "@components/StatTile";
import TimeSeriesChart from "@components/TimeSeriesChart";
import useSSE from "@/hooks/useSSE";
import api from "@/lib/api";
import { FAN_COLORS } from "@/lib/fanColors";
import { flattenFanRpm, flattenCpuTemps, flattenOemFans, flattenPower, latestLabels } from "@/lib/telemetry";

const FAN_NAMES = ["FAN1", "FAN2", "FAN3", "FAN4"];

export default function Dashboard() {
  const { samples, last, connected, error } = useSSE("/api/stream", { maxSamples: 300 });
  const [initialStatus, setInitialStatus] = useState(null);
  const [initialError, setInitialError] = useState(null);

  // Statut initial via /api/status, utile tant que le flux SSE n'a pas encore
  // livré de message (ou si le backend ne pousse pas ce détail au démarrage).
  useEffect(() => {
    let cancelled = false;
    api.status().then((res) => {
      if (cancelled) return;
      if (res.ok) setInitialStatus(res.data);
      else setInitialError(res.error);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const fans = last?.fans?.length ? last.fans : initialStatus?.fans || [];
  const iloOk = last?.ilo?.ok;
  const iloAvailable = last?.ilo !== undefined ? Boolean(last?.ilo) : true; // pas encore sûr -> ne pas afficher d'erreur prématurée
  const cpuTemps = last?.ilo?.cpuTemps || [];
  const oemFans = last?.ilo?.oemFans || [];
  const powerW = last?.ilo?.powerW;

  const rpmData = flattenFanRpm(samples);
  const cpuData = flattenCpuTemps(samples);
  const oemData = flattenOemFans(samples);
  const powerData = flattenPower(samples);

  const cpuLabels = latestLabels(samples, "cpuTemps");
  const oemLabels = latestLabels(samples, "oemFans");

  const rpmSeries = FAN_NAMES.map((name, i) => ({ key: `fan${i}`, label: name, color: FAN_COLORS[i] }));
  const cpuSeries = cpuLabels.map((label, i) => ({ key: `cpu${i}`, label, color: FAN_COLORS[i % FAN_COLORS.length] }));
  const oemSeries = oemLabels.map((label, i) => ({ key: `oem${i}`, label, color: FAN_COLORS[i % FAN_COLORS.length] }));

  const noEspData = !connected && !fans.length && (error || initialError);

  return (
    <div className="page">
      <div className="section-title-row">
        <h1>Dashboard</h1>
        <div className="app-status">
          <span className={`badge ${connected ? "ok" : "error"}`}>
            <span className="badge-dot" />
            flux live {connected ? "connecté" : "déconnecté"}
          </span>
          <span className={`badge ${last?.ilo === null || last?.ilo === undefined ? "warn" : iloOk ? "ok" : "error"}`}>
            <span className="badge-dot" />
            iLO {last?.ilo === null ? "désactivé" : last?.ilo === undefined ? "en attente" : iloOk ? "ok" : "erreur"}
          </span>
        </div>
      </div>

      {noEspData && (
        <div className="empty-state">
          ESP32 injoignable ({error || initialError}). Les valeurs afficheront "n/a" jusqu'au retour de la connexion.
        </div>
      )}

      <div>
        <h2>Ventilateurs (RPM / consigne)</h2>
        <div className="grid grid-stats">
          {FAN_NAMES.map((name, i) => {
            const f = fans.find((x) => x.i === i) || fans[i];
            return (
              <StatTile
                key={name}
                label={name}
                color={FAN_COLORS[i]}
                value={f ? f.rpm : null}
                unit="tr/min"
                sub={f ? `consigne ${f.duty}%` : "n/a"}
              />
            );
          })}
        </div>
      </div>

      <div>
        <h2>Températures CPU (iLO)</h2>
        <div className="grid grid-stats">
          {iloAvailable && cpuTemps.length ? (
            cpuTemps.map((c, i) => (
              <StatTile key={c.label || i} label={c.label || `CPU${i}`} value={c.c} unit="°C" color={FAN_COLORS[i % FAN_COLORS.length]} />
            ))
          ) : (
            <StatTile label="CPU" value={null} sub="iLO indisponible" />
          )}
        </div>
      </div>

      <div>
        <h2>Ventilateurs OEM (iLO)</h2>
        <div className="grid grid-stats">
          {iloAvailable && oemFans.length ? (
            oemFans.map((f, i) => (
              <StatTile key={f.label || i} label={f.label || `OEM${i}`} value={f.pct} unit={/rpm/i.test(f.units || "") ? "tr/min" : "%"} color={FAN_COLORS[i % FAN_COLORS.length]} />
            ))
          ) : (
            <StatTile label="Ventilos OEM" value={null} sub="iLO indisponible" />
          )}
        </div>
      </div>

      <div>
        <h2>Puissance</h2>
        <div className="grid grid-stats">
          <StatTile label="Puissance serveur" value={typeof powerW === "number" ? powerW : null} unit="W" sub={iloAvailable ? undefined : "iLO indisponible"} />
        </div>
      </div>

      <div className="grid grid-charts">
        <TimeSeriesChart title="RPM par ventilo" data={rpmData} series={rpmSeries} unit="tr/min" />
        <TimeSeriesChart title="Températures CPU" data={cpuData} series={cpuSeries} unit="°C" />
        <TimeSeriesChart title="Vitesse ventilos OEM" data={oemData} series={oemSeries} unit="%" />
        <TimeSeriesChart title="Puissance" data={powerData} series={[{ key: "power", label: "Puissance", color: FAN_COLORS[0] }]} unit="W" />
      </div>
    </div>
  );
}
