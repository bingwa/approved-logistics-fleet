"use client";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { money } from "./shared";

// Loaded only on the dashboard (see Overview), so other pages never download the chart library.
const axisTick = { fill: "var(--ink-3)", fontSize: 11 };
const compact = (v: number) =>
  v >= 1_000_000 ? (v / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M" : v >= 1000 ? Math.round(v / 1000) + "k" : String(v);

export const costSeries = [
  { key: "fuel", name: "Fuel", color: "var(--chart-1)" },
  { key: "maintenance", name: "Maintenance", color: "var(--chart-2)" },
  { key: "compliance", name: "Compliance", color: "var(--chart-3)" },
] as const;

type TipProps = {
  active?: boolean;
  label?: string | number;
  payload?: { name?: string; value?: number; color?: string; dataKey?: string | number }[];
};
function ChartTip({ active, label, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <strong>{label}</strong>
      {payload.map((p) => (
        <span key={String(p.dataKey)}>
          <span>
            <i style={{ "--swatch": p.color } as React.CSSProperties} />
            {p.name}
          </span>
          {money(p.value)}
        </span>
      ))}
    </div>
  );
}

export function CostTrend({ data }: { data: { label: string; fuel: number; maintenance: number; compliance: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
        <defs>
          {costSeries.map((s) => (
            <linearGradient key={s.key} id={"cost-" + s.key} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={s.color} stopOpacity={0.22} />
              <stop offset="95%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
        <YAxis tick={axisTick} tickFormatter={compact} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<ChartTip />} cursor={{ stroke: "var(--border)" }} />
        {costSeries.map((s) => (
          <Area
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stackId="cost"
            stroke={s.color}
            strokeWidth={2}
            fill={"url(#cost-" + s.key + ")"}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function FuelByVehicle({ data }: { data: { label: string; spend: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} interval={0} />
        <YAxis tick={axisTick} tickFormatter={compact} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<ChartTip />} cursor={{ fill: "var(--surface-sunken)", fillOpacity: 0.6 }} />
        <Bar dataKey="spend" name="Fuel spend" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={44} />
      </BarChart>
    </ResponsiveContainer>
  );
}
