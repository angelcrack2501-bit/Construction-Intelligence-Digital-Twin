/** Always formats as USD-style grouping regardless of host locale — bare
 * `.toLocaleString()` silently uses the runtime's default locale, which on
 * some machines groups thousands with periods (e.g. "38.029.500" instead of
 * "38,029,500"), corrupting every dollar figure in the app. */
export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function formatUsd(cents: number): string {
  return `$${formatCents(cents)}`;
}

export function formatNumber(value: number, maximumFractionDigits = 1): string {
  return value.toLocaleString("en-US", { maximumFractionDigits });
}
