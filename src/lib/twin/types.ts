// TS mirrors of the String-typed status/category/type fields in schema.prisma
// (SQLite has no enum support — see the comment at the top of that file).

export type ElementType = "UNIT" | "COMMON_AREA" | "STRUCTURAL";
export type ProgressStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "DELAYED";
export type ActivityCategory = "SITE" | "STRUCTURE" | "MEP" | "FINISHES";
export type MaterialStatus = "OK" | "LOW" | "CRITICAL";
export type DocumentType = "ACTA" | "ORDEN" | "FACTURA" | "INFORME" | "ESPECIFICACION";
export type DocumentStatus = "UPLOADED" | "PROCESSING" | "STRUCTURED" | "VALIDATED";
export type IncidentSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type IncidentStatus = "OPEN" | "RESOLVED";

// The seeded dataset spans the full project lifecycle: empty lot (Month 0)
// through mid-construction (Month 6, the default "as of today" snapshot —
// see Project.currentMonth) through full delivery. Every tower's last
// activity actually finishes at Month 10 given the seeded schedule/delays
// (verified against the schedule engine, not eyeballed); Months 11-12 are
// the "delivered and occupied" buffer.
export const TOTAL_MONTHS = 12;
export const PROJECT_COMPLETION_MONTH = 10;

export interface Finding {
  id: string;
  title: string;
  severity: IncidentSeverity;
  category: "SCHEDULE" | "COST" | "MATERIAL" | "QUALITY";
  explanation: string;
  evidence: Record<string, unknown>;
  source: string; // human-readable pointer to where the data came from
  towerId?: string;
  towerName?: string;
}
