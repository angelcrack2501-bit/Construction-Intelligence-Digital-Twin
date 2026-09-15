import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "../prisma";
import { createWorld } from "./persistence";
import { createWorldScenario, resolveScenarioState, runScenario, listRuns, getLatestRun } from "./scenario";
import { DEFAULT_ENVIRONMENT } from "./environment";
import { buildHydrogenPlantState, HYDROGEN_DOMAIN, H2_IDS } from "./domains/hydrogen-plant";
import type { WorldEntity, WorldState } from "./types";

function agent(id: string, x: number, z: number, goal: { x: number; z: number }, speed = 2): WorldEntity {
  return { id, type: "worker", name: id, position: { x, y: 0, z }, properties: { speed }, relations: [], metadata: { goal } };
}

describe("Scenario Engine 2.0 (real SQLite integration, mission section 8)", () => {
  const createdWorldIds: string[] = [];

  afterEach(async () => {
    while (createdWorldIds.length) {
      const id = createdWorldIds.pop()!;
      const scenarios = await prisma.worldScenario.findMany({ where: { worldId: id } });
      for (const s of scenarios) await prisma.simulationRun.deleteMany({ where: { scenarioId: s.id } });
      await prisma.worldScenario.deleteMany({ where: { worldId: id } });
      await prisma.worldSnapshot.deleteMany({ where: { worldId: id } });
      await prisma.world.delete({ where: { id } }).catch(() => {});
    }
  });

  const baseState: WorldState = { entities: [agent("worker-1", 0, 0, { x: 10, z: 0 }, 2)] };

  it("creates a scenario as baseline + worldChanges, and resolveScenarioState replays them deterministically", async () => {
    const { world, snapshot } = await createWorld("Scenario Test World", "world", baseState);
    createdWorldIds.push(world.id);

    const scenario = await createWorldScenario(world.id, snapshot.id, "Rain scenario", [
      { intent: "modify_world", target: "worker-1", operation: "set_property", parameters: { key: "note", value: "rerouted" } },
    ]);

    const resolved = await resolveScenarioState(scenario);
    expect(resolved.entities[0].properties.note).toBe("rerouted");

    // The baseline snapshot itself is untouched — resolving a scenario never writes back into it.
    const baselineReloaded = await prisma.worldSnapshot.findUniqueOrThrow({ where: { id: snapshot.id } });
    expect(JSON.parse(baselineReloaded.stateJson).entities[0].properties.note).toBeUndefined();
  });

  it("refuses to create a scenario whose worldChanges don't actually apply to the baseline", async () => {
    const { world, snapshot } = await createWorld("Invalid Scenario World", "world", baseState);
    createdWorldIds.push(world.id);

    await expect(
      createWorldScenario(world.id, snapshot.id, "Broken scenario", [{ intent: "x", target: "nonexistent-entity", operation: "move", parameters: { x: 1 } }])
    ).rejects.toThrow();
  });

  it("runScenario executes the REAL Simulation Engine and persists seed/config/result/metrics/duration as their own row", async () => {
    const { world, snapshot } = await createWorld("Run Test World", "world", baseState);
    createdWorldIds.push(world.id);
    const scenario = await createWorldScenario(world.id, snapshot.id, "Baseline run", [], DEFAULT_ENVIRONMENT, { steps: 10, dt: 1, seed: "run-test-seed" });

    const run = await runScenario(scenario.id);
    expect(run.seed).toBe("run-test-seed");
    expect(run.result.steps).toHaveLength(10);
    expect(run.metrics.find((m) => m.name === "completionRate")?.value).toBe(1); // the one worker reaches x=10 well within 10 steps at speed 2
    expect(run.durationMs).toBeGreaterThanOrEqual(0);

    const runs = await listRuns(scenario.id);
    expect(runs).toHaveLength(1);
    const latest = await getLatestRun(scenario.id);
    expect(latest!.id).toBe(run.id);
  });

  it("running the SAME scenario twice with the same seed produces two persisted rows with identical results — reproducibility survives persistence, not just in-memory", async () => {
    const { world, snapshot } = await createWorld("Repro Test World", "world", baseState);
    createdWorldIds.push(world.id);
    const scenario = await createWorldScenario(world.id, snapshot.id, "Repro scenario", [], DEFAULT_ENVIRONMENT, { steps: 5, dt: 1, seed: "fixed-seed" });

    const run1 = await runScenario(scenario.id);
    const run2 = await runScenario(scenario.id);
    expect(run1.id).not.toBe(run2.id); // two distinct rows, never overwriting
    expect(run1.result).toEqual(run2.result);
    expect(run1.metrics).toEqual(run2.metrics);
  });

  it("routes a HYDROGEN_DOMAIN world's runScenario through domain-registry.ts's real process-plant physics, end to end through the database — not just in unit tests calling runSimulation directly", async () => {
    const { world, snapshot } = await createWorld("AXON Integration Test Plant", HYDROGEN_DOMAIN, buildHydrogenPlantState());
    createdWorldIds.push(world.id);
    const scenario = await createWorldScenario(world.id, snapshot.id, "Escenario B — Falla Crítica", [
      { intent: "induce_fault", target: H2_IDS.ELECTROLYZER, operation: "set_property", parameters: { key: "fault", value: true } },
    ], DEFAULT_ENVIRONMENT, { steps: 180, dt: 1, seed: "axon-integration-seed" });

    const run = await runScenario(scenario.id);
    // Real domain metrics present (HYDROGEN_METRICS, not the generic agent-shaped DEFAULT_METRICS) — proves domain-registry.ts's lookup actually fired for this world's domain.
    expect(run.metrics.find((m) => m.name === "maxTankPressure")!.value).toBeGreaterThanOrEqual(350);
    expect(run.metrics.find((m) => m.name === "emergencyShutdownTriggered")!.value).toBe(1);
    // recordPropertyHistory was applied automatically from the plugin, not requested by the caller.
    expect(run.result.steps[0].propertySnapshot).toBeDefined();
  });
});
