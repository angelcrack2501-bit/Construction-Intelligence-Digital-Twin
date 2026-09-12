import type { Finding } from "@/lib/twin/types";

const SEVERITY_STYLES: Record<Finding["severity"], string> = {
  LOW: "bg-slate-100 text-slate-700 ring-slate-300",
  MEDIUM: "bg-amber-100 text-amber-800 ring-amber-300",
  HIGH: "bg-orange-100 text-orange-800 ring-orange-300",
  CRITICAL: "bg-red-100 text-red-800 ring-red-300",
};

export function SeverityBadge({ severity }: { severity: Finding["severity"] }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${SEVERITY_STYLES[severity]}`}>
      {severity}
    </span>
  );
}

const CATEGORY_STYLES: Record<Finding["category"], string> = {
  SCHEDULE: "bg-blue-50 text-blue-700 ring-blue-200",
  COST: "bg-purple-50 text-purple-700 ring-purple-200",
  MATERIAL: "bg-amber-50 text-amber-700 ring-amber-200",
  QUALITY: "bg-red-50 text-red-700 ring-red-200",
};

export function CategoryBadge({ category }: { category: Finding["category"] }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${CATEGORY_STYLES[category]}`}>
      {category}
    </span>
  );
}

const STATUS_STYLES: Record<string, string> = {
  NOT_STARTED: "bg-slate-100 text-slate-500 ring-slate-300",
  IN_PROGRESS: "bg-blue-100 text-blue-700 ring-blue-300",
  COMPLETED: "bg-emerald-100 text-emerald-700 ring-emerald-300",
  DELAYED: "bg-red-100 text-red-700 ring-red-300",
  OK: "bg-emerald-100 text-emerald-700 ring-emerald-300",
  LOW_STOCK: "bg-amber-100 text-amber-800 ring-amber-300",
  CRITICAL: "bg-red-100 text-red-800 ring-red-300",
  OPEN: "bg-red-100 text-red-700 ring-red-300",
  RESOLVED: "bg-slate-100 text-slate-500 ring-slate-300",
};

export function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status] ?? "bg-slate-100 text-slate-600 ring-slate-300";
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${style}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function SimulationBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-violet-700 ring-1 ring-inset ring-violet-300">
      Simulation — not a prediction
    </span>
  );
}
