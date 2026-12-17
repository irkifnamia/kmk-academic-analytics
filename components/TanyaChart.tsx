"use client";
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { GroupedBars, TrendLines } from "./charts";
import { colLabel, cellText } from "@/lib/tanya/format";

const COLORS = ["#3b47b0", "#c99000", "#e0242b", "#7f89d6", "#1b2266", "#ec6b6f", "#8a6d00", "#b9bed3"];
/** Most categories drawn; a longer answer is shown in the table only. */
const MAX_POINTS = 40;

export type Carta = { jenis: "bar" | "line" | "pie" | "tiada"; x: string; y: string[] };

/** The chart the AI chose for a Tanya data answer, drawn only when the columns it names exist and hold numbers. */
export function TanyaChart({ carta, columns, types, rows }: { carta: Carta; columns: string[]; types: string[]; rows: unknown[][] }) {
  const xi = columns.indexOf(carta.x);
  const ys = carta.y.map((y) => columns.indexOf(y)).filter((i) => i >= 0 && types[i] === "num");
  if (carta.jenis === "tiada" || xi < 0 || !ys.length || rows.length < 2 || rows.length > MAX_POINTS) return null;
  const data = rows.map((r) => ({ label: cellText(r[xi]), ...Object.fromEntries(ys.map((i) => [columns[i], r[i] === null ? null : Number(r[i])])) }));
  const series = ys.map((i, k) => ({ key: columns[i], label: colLabel(columns[i]), color: COLORS[k % COLORS.length] }));
  const vals = data.flatMap((d) => ys.map((i) => (d as Record<string, unknown>)[columns[i]])).filter((v): v is number => typeof v === "number");
  const int = vals.every((v) => Number.isInteger(v));
  const pct = series.every((s) => /peratus|pct|percent/.test(s.key));

  if (carta.jenis === "pie" && rows.length <= 8 && ys.length === 1) {
    const key = columns[ys[0]];
    return (
      <ResponsiveContainer width="100%" height={260}>
        <PieChart>
          <Pie data={data} dataKey={key} nameKey="label" innerRadius="45%" outerRadius="80%" paddingAngle={1} isAnimationActive={false}
            label={({ value }) => cellText(value)}>
            {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
          </Pie>
          <Tooltip formatter={(v) => [cellText(v), colLabel(key)]} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    );
  }
  if (carta.jenis === "line") return <TrendLines rows={data} series={series} pct={pct} />;
  return <GroupedBars rows={data} series={series} int={int} tilt={data.length > 6 || data.some((d) => d.label.length > 8)} domain={pct ? [0, 100] : undefined} />;
}
