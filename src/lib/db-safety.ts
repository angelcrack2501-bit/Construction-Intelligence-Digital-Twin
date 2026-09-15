/**
 * Data Integrity Hardening (Fase 4.5) — a real incident, not a hypothetical
 * one: on 2026-09-13, a test's `afterAll` ran `prisma.X.deleteMany({ where:
 * { projectId } })` in a chain of 12 calls after its `beforeAll` timed out
 * without ever assigning `projectId`. Prisma treats an `undefined` value in
 * a filter object as "no constraint on this field" — NOT "match nothing" —
 * so every one of those deleteMany calls matched and deleted every row in
 * its table, across every project in the shared dev database.
 *
 * `requireId` is the explicit guard the incident review asked for: call it
 * on every id that will be interpolated into a `deleteMany`/`updateMany`
 * filter, and a missing id becomes a loud, immediate thrown error instead of
 * a silently-unfiltered mass mutation. This deliberately does NOT rely on
 * Prisma's own behavior (the whole point is that behavior is the trap) and
 * deliberately does NOT apply to singular `delete`/`update` calls — Prisma's
 * generated types already require a defined unique field for those, so the
 * TypeScript compiler (not this function) is the real guard there; adding
 * this on top would be a redundant guard for a class of bug that can't reach
 * that code path in the first place.
 */
export class MissingRequiredIdError extends Error {
  constructor(label: string) {
    super(`Refusing to run a multi-row database operation: "${label}" is missing. This would otherwise match every row in the table, not none — see src/lib/db-safety.ts.`);
    this.name = "MissingRequiredIdError";
  }
}

/** Throws if `value` is falsy (undefined, null, or empty string); otherwise returns it narrowed to `string`. Call this immediately before any `deleteMany`/`updateMany` whose `where` filter is built from a variable, not a literal. */
export function requireId(value: string | null | undefined, label: string): string {
  if (!value) throw new MissingRequiredIdError(label);
  return value;
}
