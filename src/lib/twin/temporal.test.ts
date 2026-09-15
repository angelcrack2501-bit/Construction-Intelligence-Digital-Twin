import { describe, it, expect } from "vitest";
import { currentTemporalState, type TemporalState } from "./temporal";

describe("currentTemporalState", () => {
  const timeline: TemporalState<string>[] = [
    { validFrom: 0, validTo: 90, state: "foundation" },
    { validFrom: 90, validTo: 180, state: "structure" },
    { validFrom: 180, validTo: null, state: "finishes" },
  ];

  it("returns the state whose range contains the given day", () => {
    expect(currentTemporalState(timeline, 45)).toBe("foundation");
    expect(currentTemporalState(timeline, 90)).toBe("structure");
    expect(currentTemporalState(timeline, 179)).toBe("structure");
  });

  it("treats a null validTo as still current, with no upper bound", () => {
    expect(currentTemporalState(timeline, 180)).toBe("finishes");
    expect(currentTemporalState(timeline, 100000)).toBe("finishes");
  });

  it("returns null before the first state begins", () => {
    expect(currentTemporalState(timeline, -1)).toBeNull();
  });
});
