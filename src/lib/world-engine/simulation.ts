/**
 * Deterministic Simulation Engine (mission section 9) — `state -> rules ->
 * timestep -> state'`, run entirely without a UI (see simulation.test.ts,
 * none of which touches React). An "agent" is any WorldEntity with a
 * `metadata.goal` (agents.ts); a "zone" is any entity of type "zone"; a
 * "sensor" is any entity of type "sensor". No fixed vocabulary is baked in
 * beyond that — a domain plugin (construction, naval, ...) just needs to
 * produce WorldEntities shaped this way to get real simulation for free.
 *
 * Reproducibility (mission section 14): the ONLY randomness anywhere in
 * this file flows through a single `createSeededRng(config.seed)` call —
 * see simulation.test.ts's "same seed -> identical result" test, which
 * actually asserts byte-for-byte-equal output rather than just claiming it.
 */
import type { WorldEntity, WorldPosition, WorldPropertyValue, WorldState } from "./types";
import { cloneState } from "./world-model";
import { getAgentGoal, stepAgent } from "./agents";
import { generateSensorReading, type SensorReading } from "./sensors";
import type { WorldEnvironment } from "./environment";
import type { SimulationEvent } from "./events";
import { computeMetrics, type AgentRunStat, type MetricDefinition, type SimulationMetric } from "./metrics";
import { createSeededRng } from "./rng";

export interface SimulationConfig {
  steps: number;
  dt: number;
  seed: string;
  /**
   * When true, every step's trace also records a full property snapshot of
   * every entity (see SimulationStepTrace.propertySnapshot) — needed by
   * domains whose state is properties evolving over time (a tank's
   * pressure), not positions (agents.ts already covers that case). Off by
   * default: for a world with thousands of entities over thousands of
   * steps this would be a real storage cost (see the World Engine scaling
   * assessment) — it is opt-in, for small pedagogical/demo-scale worlds
   * like the Golden Campus or a plant simulation, not the default posture.
   */
  recordPropertyHistory?: boolean;
}

export interface ProcessStepContext {
  step: number;
  time: number;
  dt: number;
  environment: WorldEnvironment;
  /** Every entity's state as of the START of this step (before this step's own updates) — never the array being built mid-map, so a process function's output never depends on entity iteration order. */
  allEntities: WorldEntity[];
}

export interface ProcessStepResult {
  entity: WorldEntity;
  events?: SimulationEvent[];
}

/**
 * The domain-plugin seam for non-agent, property-driven simulation (mission
 * follow-up: a hydrogen tank's pressure isn't a position an agent walks
 * toward — it's a property that evolves under rules each tick). Applied to
 * every entity that is NOT an agent (agents.ts's stepAgent already owns
 * entities with a `metadata.goal`) — a process function decides for itself,
 * via `entity.type`, whether it has anything to do with a given entity, and
 * returns it unchanged if not. This keeps the core engine's `state -> rules
 * -> timestep -> state'` loop exactly one loop for every domain (construction
 * campus, hydrogen plant, or anything else) rather than a second, competing
 * simulation engine per domain.
 */
export type ProcessStepFn = (entity: WorldEntity, ctx: ProcessStepContext) => ProcessStepResult;

export interface SimulationStepTrace {
  step: number;
  time: number;
  /** Every agent's position AFTER this step's movement — enough for the UI to scrub/play back real motion without re-running the simulation. */
  agentPositions: Record<string, WorldPosition>;
  events: SimulationEvent[];
  sensorReadings: SensorReading[];
  /** Present only when `config.recordPropertyHistory` is true — every entity's full property bag after this step, keyed by entity id. */
  propertySnapshot?: Record<string, Record<string, WorldPropertyValue>>;
}

export interface SimulationResult {
  finalState: WorldState;
  steps: SimulationStepTrace[];
  metrics: SimulationMetric[];
  agentStats: AgentRunStat[];
}

function isZone(e: WorldEntity): boolean {
  return e.type === "zone";
}

function isSensor(e: WorldEntity): boolean {
  return e.type === "sensor";
}

function isAgent(e: WorldEntity): boolean {
  return getAgentGoal(e) !== null;
}

/** AABB containment on the XZ ground plane — a campus zone is a footprint, not a volume; y is deliberately ignored so an agent at any height over a zone still counts as inside it. */
function isInsideZone(position: WorldPosition, zone: WorldEntity): boolean {
  const dims = zone.dimensions ?? { width: 1, height: 1, depth: 1 };
  return Math.abs(position.x - zone.position.x) <= dims.width / 2 && Math.abs(position.z - zone.position.z) <= dims.depth / 2;
}

export function runSimulation(
  initialState: WorldState,
  environment: WorldEnvironment,
  config: SimulationConfig,
  metricDefinitions?: MetricDefinition[],
  processStep?: ProcessStepFn
): SimulationResult {
  let state = cloneState(initialState);
  const rng = createSeededRng(config.seed);
  const zones = state.entities.filter(isZone);

  const agentStats = new Map<string, AgentRunStat>();
  for (const agent of state.entities.filter(isAgent)) {
    agentStats.set(agent.id, { entityId: agent.id, distanceTravelled: 0, arrivedAtStep: null, arrivedAtTime: null });
  }

  // Which zones each agent currently occupies — tracked across steps purely
  // to detect ENTER/EXIT transitions (mission's own event vocabulary), not
  // just "is inside now."
  const occupancy = new Map<string, Set<string>>();
  for (const agent of state.entities.filter(isAgent)) {
    occupancy.set(agent.id, new Set(zones.filter((z) => isInsideZone(agent.position, z)).map((z) => z.id)));
  }

  const steps: SimulationStepTrace[] = [];

  for (let step = 1; step <= config.steps; step++) {
    const time = Math.round(step * config.dt * 1000) / 1000;
    const events: SimulationEvent[] = [];
    const entitiesAtStepStart = state.entities;

    state = {
      entities: state.entities.map((entity) => {
        if (isAgent(entity)) {
          const result = stepAgent(entity, config.dt, environment.weather);
          const stat = agentStats.get(entity.id)!;
          stat.distanceTravelled = Math.round((stat.distanceTravelled + result.distanceMoved) * 1000) / 1000;
          if (result.arrivedThisStep && stat.arrivedAtStep === null) {
            stat.arrivedAtStep = step;
            stat.arrivedAtTime = time;
            events.push({ type: "entity_state_changed", step, time, entityId: entity.id, details: { state: "arrived" } });
          }
          return result.entity;
        }
        if (processStep) {
          const result = processStep(entity, { step, time, dt: config.dt, environment, allEntities: entitiesAtStepStart });
          if (result.events) events.push(...result.events);
          return result.entity;
        }
        return entity;
      }),
    };

    const agentPositions: Record<string, WorldPosition> = {};
    for (const agent of state.entities.filter(isAgent)) {
      agentPositions[agent.id] = agent.position;
      const previousZones = occupancy.get(agent.id) ?? new Set<string>();
      const currentZones = new Set(zones.filter((z) => isInsideZone(agent.position, z)).map((z) => z.id));
      for (const zoneId of currentZones) {
        if (!previousZones.has(zoneId)) events.push({ type: "entity_entered_zone", step, time, entityId: agent.id, details: { zoneId } });
      }
      for (const zoneId of previousZones) {
        if (!currentZones.has(zoneId)) events.push({ type: "entity_left_zone", step, time, entityId: agent.id, details: { zoneId } });
      }
      occupancy.set(agent.id, currentZones);
    }

    const currentAgents = state.entities.filter(isAgent);
    const sensorReadings = state.entities.filter(isSensor).map((sensor) => generateSensorReading(sensor, currentAgents, step, time, environment, rng));

    events.push({ type: "time_elapsed", step, time, details: {} });

    const propertySnapshot = config.recordPropertyHistory
      ? Object.fromEntries(state.entities.map((e) => [e.id, e.properties]))
      : undefined;

    steps.push({ step, time, agentPositions, events, sensorReadings, propertySnapshot });
  }

  const allEvents = steps.flatMap((s) => s.events);
  const metrics = computeMetrics(
    { agentStats: [...agentStats.values()], events: allEvents, totalSteps: config.steps, dt: config.dt, finalState: state, steps },
    metricDefinitions
  );

  return { finalState: state, steps, metrics, agentStats: [...agentStats.values()] };
}
