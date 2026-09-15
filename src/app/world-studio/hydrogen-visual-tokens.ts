/**
 * Shared color/status vocabulary for the hydrogen-plant domain's UI — one
 * source of truth so the 3D viewer, the equipment hierarchy tree, and the
 * KPI gauges always agree on what "venting" or "critical" looks like,
 * instead of three components hand-maintaining the same hex values.
 */
export const H2_TYPE_ICON: Record<string, string> = {
  h2_storage_tank: "🛢️",
  pem_electrolyzer: "⚡",
  compressor: "🌀",
  pressure_relief_valve: "🔧",
  fuel_cell: "🔋",
};

export const H2_STATUS_COLOR: Record<string, string> = {
  nominal: "#22c55e",
  warning: "#eab308",
  venting: "#f97316",
  critical: "#ef4444",
  fault: "#f97316",
  emergency_shutdown: "#7f1d1d",
  isolated: "#475569",
  idle: "#94a3b8",
  high_load: "#eab308",
};

export const H2_STATUS_LABEL: Record<string, string> = {
  nominal: "Nominal",
  warning: "Advertencia",
  venting: "Venteando",
  critical: "Crítico",
  fault: "Falla",
  emergency_shutdown: "Parada de emergencia",
  isolated: "Aislado",
  idle: "En espera",
  high_load: "Carga alta",
};

/**
 * Statuses where the 3D viewer should show an active alert (a status
 * beacon glow / edge tint) — deliberately excludes "nominal"/"idle" so
 * routine equipment reads as neutral industrial hardware in its own real
 * material color instead of the whole body being painted the status color.
 * A real plant doesn't paint a tank green when it's fine; it lights a
 * small indicator lamp.
 */
export const H2_ALERT_STATUSES = new Set(["warning", "venting", "critical", "fault", "emergency_shutdown", "high_load"]);

/** Of the alert statuses, the ones urgent enough to pulse rather than glow steadily. */
export const H2_PULSING_STATUSES = new Set(["venting", "critical", "fault"]);
