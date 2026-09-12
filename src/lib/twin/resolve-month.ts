import { TOTAL_MONTHS } from "./types";

export function resolveMonth(monthParam: string | undefined, fallback: number, minMonth = 1): number {
  const m = monthParam ? Number(monthParam) : NaN;
  if (Number.isFinite(m) && m >= minMonth && m <= TOTAL_MONTHS) return m;
  return fallback;
}
