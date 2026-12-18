import { useEffect, useState } from "react";

// Slider 0-100% pour un ventilo, avec lecture RPM/duty actuels.
// onChange(pct) est appelé au relâchement du slider (pas à chaque pixel) pour
// éviter de spammer le backend/ESP.
export default function FanControl({ name, color, rpm, duty, pct, onChange, disabled }) {
  const [local, setLocal] = useState(pct ?? 0);

  useEffect(() => {
    setLocal(pct ?? 0);
  }, [pct]);

  return (
    <div className="card fan-control">
      <div className="fan-control-header">
        <div className="fan-name">
          <span className="swatch" style={{ background: color }} />
          {name}
        </div>
        <div className="fan-readout">
          {rpm === null || rpm === undefined ? "n/a" : `${Math.round(rpm)} tr/min`}
          {duty !== undefined && duty !== null ? ` · consigne ${duty}%` : ""}
        </div>
      </div>
      <div className="fan-slider-row">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={local}
          disabled={disabled}
          onChange={(e) => setLocal(Number(e.target.value))}
          onMouseUp={(e) => onChange?.(Number(e.target.value))}
          onTouchEnd={(e) => onChange?.(Number(e.target.value))}
          onKeyUp={(e) => onChange?.(Number(e.target.value))}
        />
        <span className="fan-pct">{local}%</span>
      </div>
    </div>
  );
}
