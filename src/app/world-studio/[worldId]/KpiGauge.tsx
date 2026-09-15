"use client";

/**
 * Circular KPI gauge — hand-rolled SVG, zero new dependency (matches the
 * project's standing "no añadir dependencia innecesaria" discipline; this
 * is a ~40-line ring, not a reason to pull in a charting library). Every
 * number it draws is a real value the caller already computed from live
 * simulation state — the gauge itself performs no computation beyond
 * turning a 0–100 percent into an arc length.
 */
const SIZE = 92;
const STROKE = 8;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export type KpiStatus = "nominal" | "warning" | "critical" | "neutral";

const STATUS_COLOR: Record<KpiStatus, string> = {
  nominal: "#22d3ee",
  warning: "#eab308",
  critical: "#ef4444",
  neutral: "#64748b",
};

export function KpiGauge({
  label,
  value,
  percent,
  status,
  caption,
}: {
  label: string;
  value: string;
  percent: number;
  status: KpiStatus;
  caption?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = CIRCUMFERENCE * (1 - clamped / 100);
  const color = STATUS_COLOR[status];

  return (
    <div className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
      <div className="relative" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} className="-rotate-90">
          <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="#1e293b" strokeWidth={STROKE} />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={color}
            strokeWidth={STROKE}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 0.4s ease, stroke 0.4s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-sm font-bold text-white">{value}</span>
        </div>
      </div>
      {caption && (
        <div className={`flex items-center gap-1 text-[10px] font-medium ${status === "nominal" ? "text-emerald-400" : status === "warning" ? "text-amber-400" : status === "critical" ? "text-red-400" : "text-slate-400"}`}>
          <span>{status === "nominal" ? "✓" : status === "critical" ? "⚠" : status === "warning" ? "⚠" : "–"}</span>
          <span>{caption}</span>
        </div>
      )}
    </div>
  );
}
