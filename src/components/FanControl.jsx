import { useEffect, useState } from "react";

// Slider 0-100% pour un ventilo, avec lecture RPM/duty actuels.
// onChange(pct) est appelé au relâchement du slider (pointeur : souris, doigt, stylet)
// ou après une touche de déplacement, pas à chaque pixel, pour éviter de spammer le backend/ESP.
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
          onPointerUp={(e) => onChange?.(Number(e.target.value))}
          onKeyUp={(e) => {
            // Seules les touches qui déplacent le curseur envoient un ordre (pas Tab, Maj...).
            if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(e.key)) {
              onChange?.(Number(e.target.value));
            }
          }}
        />
        <span className="fan-pct">{local}%</span>
      </div>
    </div>
  );
}
