import { useState, type CSSProperties } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import type { ClientTrajectory } from "../types";

interface Props {
  trajectories: ClientTrajectory[];
}

// A small, muted palette consistent with the ledger/casefile design language
// rather than Recharts' default bright primary colors.
const LINE_COLORS = ["#3d5a4c", "#a8432f", "#7a6c4f", "#4f6d8b", "#8b5a3d"];

function formatChartDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", year: "2-digit" });
}

export default function DebtTrajectoryChart({ trajectories }: Props) {
  const [selectedClientIds, setSelectedClientIds] = useState<Set<number>>(
    new Set(trajectories.slice(0, 5).map((t) => t.clientId))
  );

  if (trajectories.length === 0) {
    return (
      <p className="detail-section__hint">
        No clients have action plan history yet. Once plans are created, their debt trajectory over time
        will chart here.
      </p>
    );
  }

  function toggleClient(clientId: number) {
    setSelectedClientIds((prev) => {
      const next = new Set(prev);
      if (next.has(clientId)) {
        next.delete(clientId);
      } else {
        next.add(clientId);
      }
      return next;
    });
  }

  // Recharts wants one array of data points with a shared x-axis key. Since
  // each client's plans were created at different timestamps, we build a
  // unified timeline of all distinct dates across selected clients, and map
  // each client's debt value onto whichever dates they actually have a plan for.
  const visible = trajectories.filter((t) => selectedClientIds.has(t.clientId));

  const allDates = Array.from(
    new Set(visible.flatMap((t) => t.trajectory.map((p) => p.createdAt)))
  ).sort();

  const chartData = allDates.map((date) => {
    const point: Record<string, number | string> = { date, dateLabel: formatChartDate(date) };
    for (const client of visible) {
      const match = client.trajectory.find((p) => p.createdAt === date);
      if (match) {
        point[`client_${client.clientId}`] = match.totalDebtAtCreation;
      }
    }
    return point;
  });

  return (
    <div>
      <div className="trajectory-legend">
        {trajectories.map((t, i) => {
          const isSelected = selectedClientIds.has(t.clientId);
          return (
            <button
              key={t.clientId}
              className={`trajectory-legend__item ${isSelected ? "trajectory-legend__item--active" : ""}`}
              onClick={() => toggleClient(t.clientId)}
              style={{ "--legend-color": LINE_COLORS[i % LINE_COLORS.length] } as CSSProperties}
            >
              <span className="trajectory-legend__swatch" />
              {t.clientName}
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <p className="detail-section__hint">Select at least one client above to see their debt trajectory.</p>
      ) : (
        <div className="trajectory-chart">
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2ddd3" />
              <XAxis dataKey="dateLabel" tick={{ fontSize: 12, fill: "#5c5850" }} />
              <YAxis
                tick={{ fontSize: 12, fill: "#5c5850" }}
                tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
              />
              <Tooltip
                formatter={(value: number) => [`$${value.toLocaleString()}`, "Debt"]}
                labelFormatter={(label) => label}
                contentStyle={{ fontSize: 13, borderRadius: 6, borderColor: "#e2ddd3" }}
              />
              {trajectories.map((t, i) =>
                selectedClientIds.has(t.clientId) ? (
                  <Line
                    key={t.clientId}
                    type="monotone"
                    dataKey={`client_${t.clientId}`}
                    name={t.clientName}
                    stroke={LINE_COLORS[i % LINE_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                ) : null
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
