import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";

const AXIS_COLOR = "#8b93a1"; // gris neutre, cohérent quel que soit le nombre de séries
const GRID_COLOR = "#2a303a";

function formatTime(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

// Wrapper recharts réutilisable pour toutes les séries temporelles du dashboard.
// series: [{ key, label, color }]
export default function TimeSeriesChart({ title, data, series, unit, xKey = "t", height = 220, yDomain }) {
  const hasData = Array.isArray(data) && data.length > 0;

  return (
    <div className="card chart-card">
      <div className="chart-title-row">
        <div className="chart-title">{title}</div>
        {unit ? <div className="dim" style={{ fontSize: "0.75rem" }}>{unit}</div> : null}
      </div>
      {hasData ? (
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={data} margin={{ top: 4, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey={xKey}
              tickFormatter={formatTime}
              stroke={AXIS_COLOR}
              tick={{ fill: AXIS_COLOR, fontSize: 11 }}
              minTickGap={40}
            />
            <YAxis
              stroke={AXIS_COLOR}
              tick={{ fill: AXIS_COLOR, fontSize: 11 }}
              domain={yDomain || ["auto", "auto"]}
              width={44}
            />
            <Tooltip
              labelFormatter={formatTime}
              contentStyle={{
                background: "#161b22",
                border: "1px solid #2a303a",
                borderRadius: 8,
                fontSize: 12,
              }}
              labelStyle={{ color: AXIS_COLOR }}
            />
            {series.length >= 2 && (
              <Legend
                wrapperStyle={{ fontSize: 12, color: AXIS_COLOR }}
                formatter={(value) => <span style={{ color: AXIS_COLOR }}>{value}</span>}
              />
            )}
            {series.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                dot={false}
                strokeWidth={1.8}
                isAnimationActive={false}
                connectNulls
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <div className="empty-state" style={{ height }}>
          En attente de données...
        </div>
      )}
    </div>
  );
}
