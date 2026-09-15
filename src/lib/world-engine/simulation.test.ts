import { describe, it, expect } from "vitest";
import { runSimulation } from "./simulation";
import { DEFAULT_ENVIRONMENT } from "./environment";
import type { WorldEntity, WorldState } from "./types";

function zone(id: string, x: number, z: number, width: number, depth: number): WorldEntity {
  return { id, type: "zone", name: id, position: { x, y: 0, z }, dimensions: { width, height: 1, depth }, properties: {}, relations: [], metadata: {} };
}

function agent(id: string, x: number, z: number, goal: { x: number; z: number }, speed = 2): WorldEntity {
  return { id, type: "worker", name: id, position: { x, y: 0, z }, properties: { speed }, relations: [], metadata: { goal } };
}

function sensor(id: string, x: number, z: number, sensorType: string): WorldEntity {
  return { id, type: "sensor", name: id, position: { x, y: 0, z }, properties: { sensorType }, relations: [], metadata: {} };
}

describe("runSimulation (mission section 9 — deterministic Simulation Engine)", () => {
  it("moves an agent toward its goal, step by step, at speed*dt per step", () => {
    const state: WorldState = { entities: [agent("a1", 0, 0, { x: 10, z: 0 }, 2)] };
    const result = runSimulation(state, DEFAULT_ENVIRONMENT, { steps: 3, dt: 1, seed: "s1" });
    expect(result.steps[0].agentPositions.a1).toEqual({ x: 2, y: 0, z: 0 });
    expect(result.steps[1].agentPositions.a1).toEqual({ x: 4, y: 0, z: 0 });
    expect(result.steps[2].agentPositions.a1).toEqual({ x: 6, y: 0, z: 0 });
  });

  it("snaps exactly onto the goal and stops (never overshoots) once within one step's reach", () => {
    const state: WorldState = { entities: [agent("a1", 0, 0, { x: 5, z: 0 }, 10)] };
    const result = runSimulation(state, DEFAULT_ENVIRONMENT, { steps: 5, dt: 1, seed: "s1" });
    expect(result.finalState.entities[0].position).toEqual({ x: 5, y: 0, z: 0 });
    expect(result.finalState.entities[0].properties.state).toBe("arrived");
    // Arrives step 1 (10 units/step > 5 needed) — stays put every step after, never overshoots past x=5.
    for (const s of result.steps) expect(s.agentPositions.a1.x).toBeLessThanOrEqual(5);
  });

  it("emits entity_entered_zone / entity_left_zone events on real containment transitions, not on every step", () => {
    const state: WorldState = {
      entities: [agent("a1", -10, 0, { x: 10, z: 0 }, 5), zone("z1", 0, 0, 6, 6)],
    };
    const result = runSimulation(state, DEFAULT_ENVIRONMENT, { steps: 6, dt: 1, seed: "s1" });
    const allEvents = result.steps.flatMap((s) => s.events);
    const entered = allEvents.filter((e) => e.type === "entity_entered_zone");
    const left = allEvents.filter((e) => e.type === "entity_left_zone");
    expect(entered).toHaveLength(1);
    expect(left).toHaveLength(1);
    expect(entered[0].details.zoneId).toBe("z1");
  });

  it("weather (rain) deterministically slows agents relative to clear weather — a real, measurable effect, not a cosmetic label", () => {
    const state: WorldState = { entities: [agent("a1", 0, 0, { x: 100, z: 0 }, 2)] };
    const clear = runSimulation(state, { ...DEFAULT_ENVIRONMENT, weather: "clear" }, { steps: 5, dt: 1, seed: "s1" });
    const rain = runSimulation(state, { ...DEFAULT_ENVIRONMENT, weather: "rain" }, { steps: 5, dt: 1, seed: "s1" });
    expect(rain.finalState.entities[0].position.x).toBeLessThan(clear.finalState.entities[0].position.x);
  });

  it("generates sensor readings each step from real agent positions/environment, not placeholders", () => {
    const state: WorldState = { entities: [agent("a1", 0, 0, { x: 0, z: 0 }, 0), sensor("s1", 0, 0, "motion_sensor")] };
    const result = runSimulation(state, DEFAULT_ENVIRONMENT, { steps: 2, dt: 1, seed: "s1" });
    expect(result.steps[0].sensorReadings).toHaveLength(1);
    expect(result.steps[0].sensorReadings[0].reading).toBe(1); // one agent within range
    expect(result.steps[0].sensorReadings[0].confidence).toBeGreaterThan(0);
  });

  it("REPRODUCIBILITY (mission section 14): identical seed + config produce byte-identical results", () => {
    const state: WorldState = {
      entities: [agent("a1", 0, 0, { x: 20, z: 5 }, 3), agent("a2", -5, -5, { x: 15, z: 15 }, 1.5), zone("z1", 10, 10, 8, 8), sensor("s1", 0, 0, "temperature_sensor")],
    };
    const config = { steps: 20, dt: 1, seed: "reproducibility-seed" };
    const run1 = runSimulation(state, DEFAULT_ENVIRONMENT, config);
    const run2 = runSimulation(state, DEFAULT_ENVIRONMENT, config);
    expect(run1).toEqual(run2);
  });

  it("a DIFFERENT seed can (and does, for a sensor with jitter) diverge from another seed's result", () => {
    const state: WorldState = { entities: [sensor("s1", 0, 0, "temperature_sensor")] };
    const run1 = runSimulation(state, DEFAULT_ENVIRONMENT, { steps: 5, dt: 1, seed: "seed-a" });
    const run2 = runSimulation(state, DEFAULT_ENVIRONMENT, { steps: 5, dt: 1, seed: "seed-b" });
    expect(run1.steps.map((s) => s.sensorReadings[0].reading)).not.toEqual(run2.steps.map((s) => s.sensorReadings[0].reading));
  });

  it("computes real metrics from the run — distanceTravelled, completionRate, failures — never invented numbers", () => {
    const state: WorldState = {
      entities: [agent("a1", 0, 0, { x: 10, z: 0 }, 20), agent("a2", 0, 0, { x: 1000, z: 0 }, 0.001)], // a1 arrives fast, a2 never will in 5 steps
    };
    const result = runSimulation(state, DEFAULT_ENVIRONMENT, { steps: 5, dt: 1, seed: "s1" });
    const metric = (name: string) => result.metrics.find((m) => m.name === name)!.value;
    expect(metric("completionRate")).toBe(0.5); // 1 of 2 agents arrived
    expect(metric("failures")).toBe(1);
    expect(metric("distanceTravelled")).toBeGreaterThan(10); // at least a1's own travel
  });

  it("handles 500 steps without depending on any UI — the engine is callable standalone", () => {
    const state: WorldState = { entities: [agent("a1", 0, 0, { x: 5, z: 0 }, 0.001)] };
    const result = runSimulation(state, DEFAULT_ENVIRONMENT, { steps: 500, dt: 1, seed: "s1" });
    expect(result.steps).toHaveLength(500);
  });

  it("never mutates the WorldState passed in (cloneState discipline)", () => {
    const state: WorldState = { entities: [agent("a1", 0, 0, { x: 10, z: 0 }, 5)] };
    const originalPosition = { ...state.entities[0].position };
    runSimulation(state, DEFAULT_ENVIRONMENT, { steps: 3, dt: 1, seed: "s1" });
    expect(state.entities[0].position).toEqual(originalPosition);
  });
});
