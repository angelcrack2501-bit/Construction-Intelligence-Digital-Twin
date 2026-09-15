import { describe, it, expect } from "vitest";
import { analyzeComparisonDeterministic } from "./ai-analysis";
import { compareRuns } from "./comparison";
import type { SimulationRunRecord } from "./scenario";
import type { WorldState } from "./types";

function run(id: string, finalState: WorldState, metrics: SimulationRunRecord["metrics"]): SimulationRunRecord {
  return { id, scenarioId: `scenario-${id}`, seed: "s", config: { steps: 1, dt: 1, seed: "s" }, result: { finalState, steps: [], metrics, agentStats: [] }, metrics, durationMs: 1, createdAt: new Date().toISOString() };
}

describe("analyzeComparisonDeterministic (mission section 17 — OBSERVED/DERIVED/ASSUMED/UNKNOWN)", () => {
  it("produces an OBSERVED statement for every metric that genuinely changed, quoting real values", () => {
    const state: WorldState = { entities: [] };
    const comparison = compareRuns(run("a", state, [{ name: "timeToDestination", value: 80, unit: "s" }]), run("b", state, [{ name: "timeToDestination", value: 65, unit: "s" }]));
    const analysis = analyzeComparisonDeterministic(comparison);
    expect(analysis.source).toBe("deterministic");
    const observed = analysis.statements.filter((s) => s.confidence === "OBSERVED");
    expect(observed).toHaveLength(1);
    expect(observed[0].text).toContain("80");
    expect(observed[0].text).toContain("65");
  });

  it("produces a DERIVED statement ONLY when a real world-diff change (e.g. MOVED) coincides with a real metric change — never invents causality", () => {
    const stateA: WorldState = { entities: [{ id: "b1", type: "building", name: "B1", position: { x: 0, y: 0, z: 0 }, properties: {}, relations: [], metadata: {} }] };
    const stateB: WorldState = { entities: [{ id: "b1", type: "building", name: "B1", position: { x: 0, y: 0, z: -10 }, properties: {}, relations: [], metadata: {} }] };
    const comparison = compareRuns(run("a", stateA, [{ name: "timeToDestination", value: 80 }]), run("b", stateB, [{ name: "timeToDestination", value: 65 }]));
    const analysis = analyzeComparisonDeterministic(comparison);
    expect(analysis.statements.some((s) => s.confidence === "DERIVED")).toBe(true);
  });

  it("never produces a DERIVED statement when nothing in the world actually changed — no metric-only coincidence gets promoted to causality", () => {
    const state: WorldState = { entities: [] };
    // Metrics differ but there is no world diff to point at (e.g. environment-only change).
    const comparison = compareRuns(run("a", state, [{ name: "timeToDestination", value: 80 }]), run("b", state, [{ name: "timeToDestination", value: 65 }]));
    const analysis = analyzeComparisonDeterministic(comparison);
    expect(analysis.statements.some((s) => s.confidence === "DERIVED")).toBe(false);
  });

  it("always includes an UNKNOWN generalization disclaimer — the mission's own explicit example", () => {
    const state: WorldState = { entities: [] };
    const comparison = compareRuns(run("a", state, []), run("b", state, []));
    const analysis = analyzeComparisonDeterministic(comparison);
    expect(analysis.statements.some((s) => s.confidence === "UNKNOWN")).toBe(true);
  });

  it("reports identical results honestly when nothing changed, rather than fabricating a difference", () => {
    const state: WorldState = { entities: [] };
    const comparison = compareRuns(run("a", state, [{ name: "completionRate", value: 1 }]), run("b", state, [{ name: "completionRate", value: 1 }]));
    const analysis = analyzeComparisonDeterministic(comparison);
    expect(analysis.summary).toMatch(/ninguna/i);
  });

  it("REGRESSION: a metric declared 'lower is better' (e.g. a safety metric like maxTankPressure) that RISES is labeled '(empeora)', never '(mejora)' — catches the exact mislabeling bug a name-based heuristic produced live", () => {
    const state: WorldState = { entities: [] };
    const comparison = compareRuns(
      run("a", state, [{ name: "maxTankPressure", value: 207, unit: "bar", betterWhen: "lower" }]),
      run("b", state, [{ name: "maxTankPressure", value: 352.65, unit: "bar", betterWhen: "lower" }])
    );
    const analysis = analyzeComparisonDeterministic(comparison);
    const statement = analysis.statements.find((s) => s.text.includes("maxTankPressure"))!;
    expect(statement.text).toContain("(empeora)");
    expect(statement.text).not.toContain("(mejora)");
  });

  it("a metric declared 'higher is better' that rises is labeled '(mejora)'", () => {
    const state: WorldState = { entities: [] };
    const comparison = compareRuns(
      run("a", state, [{ name: "completionRate", value: 0.5, betterWhen: "higher" }]),
      run("b", state, [{ name: "completionRate", value: 0.9, betterWhen: "higher" }])
    );
    const analysis = analyzeComparisonDeterministic(comparison);
    const statement = analysis.statements.find((s) => s.text.includes("completionRate"))!;
    expect(statement.text).toContain("(mejora)");
  });

  it("a metric with NO declared direction (e.g. a sentinel-valued one) gets no mejora/empeora qualifier at all — never a guess", () => {
    const state: WorldState = { entities: [] };
    const comparison = compareRuns(run("a", state, [{ name: "reliefActivatedAtStep", value: -1 }]), run("b", state, [{ name: "reliefActivatedAtStep", value: 25 }]));
    const analysis = analyzeComparisonDeterministic(comparison);
    const statement = analysis.statements.find((s) => s.text.includes("reliefActivatedAtStep"))!;
    expect(statement.text).not.toContain("(mejora)");
    expect(statement.text).not.toContain("(empeora)");
  });
});
