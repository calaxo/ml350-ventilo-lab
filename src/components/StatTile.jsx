// Tuile de valeur courante (RPM, %, °C, W, ...).
// value === null/undefined -> affiche "n/a" proprement (ex: iLO absent).
export default function StatTile({ label, value, unit, sub, color, decimals = 0 }) {
  const isNa = value === null || value === undefined || Number.isNaN(value);
  const formatted = isNa
    ? "n/a"
    : typeof value === "number"
    ? value.toLocaleString("fr-FR", { maximumFractionDigits: decimals, minimumFractionDigits: decimals })
    : value;

  return (
    <div className="card stat-tile">
      <div className="label">
        {color && <span className="swatch" style={{ background: color }} />}
        {label}
      </div>
      <div className={`value${isNa ? " na" : ""}`}>
        {formatted}
        {!isNa && unit ? <span className="unit">{unit}</span> : null}
      </div>
      {sub ? <div className="sub">{sub}</div> : null}
    </div>
  );
}
