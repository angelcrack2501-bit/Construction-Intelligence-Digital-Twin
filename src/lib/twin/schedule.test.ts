import { describe, expect, it } from "vitest";
import {
  actualStartDay,
  actualEndDay,
  plannedProgressAtDay,
  actualProgressAtDay,
  scheduleSlipDays,
  floorSlice,
  progressAtDay,
  deriveStatus,
  type ScheduleActivity,
} from "./schedule";

function chain(overrides: Partial<Record<string, Partial<ScheduleActivity>>> = {}): Map<string, ScheduleActivity> {
  const base: Record<string, ScheduleActivity> = {
    a: { id: "a", plannedStartDay: 1, plannedDurationDays: 20, predecessorActivityId: null, delayDays: 0 },
    b: { id: "b", plannedStartDay: 21, plannedDurationDays: 30, predecessorActivityId: "a", delayDays: 0 },
    c: { id: "c", plannedStartDay: 51, plannedDurationDays: 10, predecessorActivityId: "b", delayDays: 0 },
  };
  for (const [key, patch] of Object.entries(overrides)) {
    base[key] = { ...base[key], ...patch };
  }
  return new Map(Object.entries(base));
}

describe("schedule engine", () => {
  it("matches plannedStartDay+duration exactly when there is no delay anywhere", () => {
    const activities = chain();
    expect(actualStartDay(activities.get("b")!, activities)).toBe(21);
    expect(actualEndDay(activities.get("c")!, activities)).toBe(61);
    expect(scheduleSlipDays(activities.get("c")!, activities)).toBe(0);
  });

  it("cascades a predecessor's own delay to every downstream activity", () => {
    const activities = chain({ a: { delayDays: 10 } });
    // a: planned [1,21) -> actual [11,31)
    expect(actualEndDay(activities.get("a")!, activities)).toBe(31);
    // b's own planned start (21) is now BEFORE a's actual end (31), so it's pushed to 31.
    expect(actualStartDay(activities.get("b")!, activities)).toBe(31);
    expect(actualEndDay(activities.get("b")!, activities)).toBe(61);
    // c inherits the same 10-day slip transitively.
    expect(scheduleSlipDays(activities.get("c")!, activities)).toBe(10);
  });

  it("does not cascade a delay onto an activity whose own planned start already absorbs it", () => {
    // b starts well after a's delayed finish, so the slip doesn't propagate.
    const activities = chain({ a: { delayDays: 2 }, b: { plannedStartDay: 100 } });
    expect(actualStartDay(activities.get("b")!, activities)).toBe(100);
    expect(scheduleSlipDays(activities.get("b")!, activities)).toBe(0);
  });

  it("progress is 0 before start, 100 at/after end, and linear in between", () => {
    const activities = chain();
    const b = activities.get("b")!; // planned [21, 51)
    expect(plannedProgressAtDay(b, 20)).toBe(0);
    expect(plannedProgressAtDay(b, 51)).toBe(100);
    expect(plannedProgressAtDay(b, 36)).toBeCloseTo(50, 5);
    expect(actualProgressAtDay(b, activities, 36)).toBeCloseTo(50, 5);
  });

  it("floorSlice divides a tower-wide activity evenly across floors bottom-up", () => {
    const activity = { plannedStartDay: 100, plannedDurationDays: 120 };
    const floor0 = floorSlice(activity, 0, 12);
    const floor11 = floorSlice(activity, 11, 12);
    expect(floor0.plannedStartDay).toBe(100);
    expect(floor0.plannedDurationDays).toBe(10);
    expect(floor11.plannedStartDay).toBe(210); // 100 + 11*10
    expect(progressAtDay(floor0.plannedStartDay, floor0.plannedDurationDays, 105)).toBeCloseTo(50, 5);
  });

  it("deriveStatus reports DELAYED only when actual meaningfully trails planned", () => {
    expect(deriveStatus(50, 50, 10, 1)).toBe("IN_PROGRESS");
    expect(deriveStatus(50, 20, 10, 1)).toBe("DELAYED");
    expect(deriveStatus(100, 100, 10, 1)).toBe("COMPLETED");
    expect(deriveStatus(0, 0, 5, 10)).toBe("NOT_STARTED");
  });
});
