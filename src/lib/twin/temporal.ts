/**
 * Temporal/4D boundary — a TYPE, not a system. This sprint's brief asked for
 * "the right abstraction so an object can eventually have validFrom/validTo/
 * state" WITHOUT building a full continuous-time engine yet, so this file is
 * deliberately small: one generic interface, plus a note on exactly how far
 * the existing schedule engine already gets us for free.
 *
 * WHERE THE TWIN'S TIME MODEL STANDS TODAY (see the Sept 2026 audit, §8):
 * `ActivitySnapshot`/`ElementSnapshot` are precomputed rows, one per
 * (entity, month) pair — 12 fixed points in time, not a continuous function.
 * But the math underneath them (`schedule.ts`: `actualProgressAtDay`,
 * `deriveStatus`, `floorSlice`, `progressAtDay`) is ALREADY day-granular and
 * has no dependency on the month-bucketing — `queries.ts`/`rooms.ts`/`mep.ts`
 * simply never call it with anything other than `month * 30`. That means the
 * real next step toward continuous 4D isn't a new storage layer, it's
 * letting a caller pass an arbitrary `day` instead of a `month` — the
 * TemporalState<T> shape below is what such a caller would get back instead
 * of "whatever the nearest precomputed snapshot says."
 *
 * NOT ATTEMPTED HERE (intentionally): switching `queries.ts` et al. to
 * accept a day instead of a month, geometry that visually changes state
 * within a month (not just a color/status flip at month boundaries), or any
 * new persistence for continuous state. Those are real, separate pieces of
 * work this type only sets up for.
 */

/** A value that only holds during [validFrom, validTo) — an open-ended range if validTo is null (still current). Day-offsets from Project.startDate, the same unit schedule.ts already uses everywhere, so this composes with the existing engine without introducing a second time representation (e.g. calendar dates) to keep in sync. */
export interface TemporalState<T> {
  validFrom: number;
  validTo: number | null;
  state: T;
}

export function currentTemporalState<T>(states: TemporalState<T>[], day: number): T | null {
  const match = states.find((s) => day >= s.validFrom && (s.validTo === null || day < s.validTo));
  return match?.state ?? null;
}
