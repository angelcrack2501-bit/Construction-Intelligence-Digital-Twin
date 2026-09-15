import { describe, it, expect } from "vitest";
import { compareRuns } from "./comparison";
import type { SimulationRunRecord } from "./scenario";
import type { WorldState } from "./types";

function run(overrides: Partial<Omit<SimulationRunRecord, "metrics" | "result">> & { finalState: WorldState; metrics: SimulationRunRecord["metrics"] }): SimulationRunRecord {
  const { finalState, metrics, ...rest } = overrides;
  return {
    id: "run",
    scenarioId: "scenario",
    seed: "s",
    config: { steps: 1, dt: 1, seed: "s" },
    result: { finalState, steps: [], metrics, agentStats: [] },
    metrics,
    durationMs: 1,
    createdAt: new Date().toISOString(),
    ...rest,
  };
}

describe("compareRuns (mission section 16 — real comparison, never invented numbers)", () => {
  it("computes delta and deltaPercent directly from the two runs' real metric values", () => {
    const state: WorldState = { entities: [] };
    const runA = run({ id: "a", scenarioId: "sA", finalState: state, metrics: [{ name: "completionRate", value: 0.92 }, { name: "timeToDestination", value: 80, unit: "s" }] });
    const runB = run({ id: "b", scenarioId: "sB", finalState: state, metrics: [{ name: "completionRate", value: 0.97 }, { name: "timeToDestination", value: 65, unit: "s" }] });

    const comparison = compareRuns(runA, runB);
    const completion = comparison.metrics.find((m) => m.name === "completionRate")!;
    expect(completion.a).toBe(0.92);
    expect(completion.b).toBe(0.97);
    expect(completion.delta).toBeCloseTo(0.05, 5);

    const time = comparison.metrics.find((m) => m.name === "timeToDestination")!;
    expect(time.delta).toBe(-15);
    expect(time.deltaPercent).toBeCloseTo(-18.75, 2);
  });

  it("reports a metric that only exists in one run as null on the other side, never defaulting to 0", () => {
    const state: WorldState = { entities: [] };
    const runA = run({ id: "a", finalState: state, metrics: [{ name: "coverage", value: 0.5 }] });
    const runB = run({ id: "b", finalState: state, metrics: [] });
    const comparison = compareRuns(runA, runB);
    const coverage = comparison.metrics.find((m) => m.name === "coverage")!;
    expect(coverage.a).toBe(0.5);
    expect(coverage.b).toBeNull();
    expect(coverage.delta).toBeNull();
  });

  it("includes a real WorldDiff between the two runs' final states, not a placeholder", () => {
    const stateA: WorldState = { entities: [{ id: "b1", type: "building", name: "B1", position: { x: 0, y: 0, z: 0 }, properties: {}, relations: [], metadata: {} }] };
    const stateB: WorldState = { entities: [{ id: "b1", type: "building", name: "B1", position: { x: 0, y: 0, z: -10 }, properties: {}, relations: [], metadata: {} }] };
    const comparison = compareRuns(run({ id: "a", finalState: stateA, metrics: [] }), run({ id: "b", finalState: stateB, metrics: [] }));
    expect(comparison.worldDiff.changes).toEqual([{ type: "MOVED", entityId: "b1", entityName: "B1", details: { from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: -10 } } }]);
  });
});
