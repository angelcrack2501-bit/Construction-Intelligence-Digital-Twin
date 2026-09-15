/**
 * Scenario Engine 2.0 (mission section 8) — a WorldScenario is a baseline
 * snapshot plus a list of WorldCommands to replay on top of it
 * (`worldChanges`), plus the environment/simulation parameters to run it
 * under. It never stores a second copy of the resulting WorldState: that
 * state is always DERIVED by replaying `worldChanges` on the baseline via
 * command.ts's `applyWorldCommands` — reproducible by construction, not by
 * convention. Running a scenario (`runScenario`) executes the REAL
 * Simulation Engine (simulation.ts) and persists every run (mission section
 * 14 — "guardar seed/configuration/result/metrics/duration"), never a
 * single mutable "current result" a later run could overwrite.
 */
import { prisma } from "../prisma";
import { requireId } from "../db-safety";
import { getSnapshot, getWorld } from "./persistence";
import { applyWorldCommands, type WorldCommand } from "./command";
import { runSimulation, type SimulationConfig, type SimulationResult } from "./simulation";
import type { SimulationMetric } from "./metrics";
import { DEFAULT_ENVIRONMENT, type WorldEnvironment } from "./environment";
import type { WorldState } from "./types";
import { getWorldDomainPlugin } from "./domain-registry";

export interface WorldScenarioRecord {
  id: string;
  worldId: string;
  baselineSnapshotId: string;
  name: string;
  worldChanges: WorldCommand[];
  environment: WorldEnvironment;
  simulationParams: SimulationConfig;
  createdAt: string;
}

export interface SimulationRunRecord {
  id: string;
  scenarioId: string;
  seed: string;
  config: SimulationConfig;
  result: SimulationResult;
  metrics: SimulationMetric[];
  durationMs: number;
  createdAt: string;
}

function toScenarioRecord(row: {
  id: string;
  worldId: string;
  baselineSnapshotId: string;
  name: string;
  worldChangesJson: string;
  environmentJson: string;
  simulationParamsJson: string;
  createdAt: Date;
}): WorldScenarioRecord {
  return {
    id: row.id,
    worldId: row.worldId,
    baselineSnapshotId: row.baselineSnapshotId,
    name: row.name,
    worldChanges: JSON.parse(row.worldChangesJson) as WorldCommand[],
    environment: JSON.parse(row.environmentJson) as WorldEnvironment,
    simulationParams: JSON.parse(row.simulationParamsJson) as SimulationConfig,
    createdAt: row.createdAt.toISOString(),
  };
}

function toRunRecord(row: { id: string; scenarioId: string; seed: string; configJson: string; resultJson: string; metricsJson: string; durationMs: number; createdAt: Date }): SimulationRunRecord {
  return {
    id: row.id,
    scenarioId: row.scenarioId,
    seed: row.seed,
    config: JSON.parse(row.configJson) as SimulationConfig,
    result: JSON.parse(row.resultJson) as SimulationResult,
    metrics: JSON.parse(row.metricsJson) as SimulationMetric[],
    durationMs: row.durationMs,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createWorldScenario(
  worldId: string,
  baselineSnapshotId: string,
  name: string,
  worldChanges: WorldCommand[],
  environment: WorldEnvironment = DEFAULT_ENVIRONMENT,
  simulationParams: SimulationConfig = { steps: 100, dt: 1, seed: `${name}-${Date.now()}` }
): Promise<WorldScenarioRecord> {
  // Validate the changes actually apply cleanly against the real baseline
  // BEFORE persisting the scenario — a scenario that can never be resolved
  // is worse than no scenario at all (mission's "nunca falsificar
  // resultados" applies just as much to silently accepting garbage input).
  const baseline = await getSnapshot(baselineSnapshotId);
  if (!baseline) throw new Error(`No baseline snapshot with id "${baselineSnapshotId}" exists.`);
  applyWorldCommands(baseline.state, worldChanges);

  const row = await prisma.worldScenario.create({
    data: {
      worldId: requireId(worldId, "worldId"),
      baselineSnapshotId: requireId(baselineSnapshotId, "baselineSnapshotId"),
      name,
      worldChangesJson: JSON.stringify(worldChanges),
      environmentJson: JSON.stringify(environment),
      simulationParamsJson: JSON.stringify(simulationParams),
    },
  });
  return toScenarioRecord(row);
}

export async function getWorldScenario(scenarioId: string): Promise<WorldScenarioRecord | null> {
  const row = await prisma.worldScenario.findUnique({ where: { id: requireId(scenarioId, "scenarioId") } });
  return row ? toScenarioRecord(row) : null;
}

export async function listWorldScenarios(worldId: string): Promise<WorldScenarioRecord[]> {
  const rows = await prisma.worldScenario.findMany({ where: { worldId: requireId(worldId, "worldId") }, orderBy: { createdAt: "asc" } });
  return rows.map(toScenarioRecord);
}

/** The scenario's actual starting world state: its baseline snapshot with `worldChanges` replayed on top — recomputed fresh every call, never cached/stale. */
export async function resolveScenarioState(scenario: WorldScenarioRecord): Promise<WorldState> {
  const baseline = await getSnapshot(scenario.baselineSnapshotId);
  if (!baseline) throw new Error(`Scenario "${scenario.id}"'s baseline snapshot "${scenario.baselineSnapshotId}" no longer exists.`);
  return applyWorldCommands(baseline.state, scenario.worldChanges);
}

/**
 * Executes the real Simulation Engine for a scenario and persists the run
 * (mission section 14: every run is its own row — seed, config, result,
 * metrics, duration — never overwriting a previous run). Looks up the
 * owning World's `domain` in domain-registry.ts to decide whether this run
 * gets a domain-specific `processStep`/metric set — a world whose domain
 * isn't registered runs exactly as it always has (pure agent/zone/sensor
 * simulation, no process-plant hook).
 */
export async function runScenario(scenarioId: string, seedOverride?: string): Promise<SimulationRunRecord> {
  const scenario = await getWorldScenario(scenarioId);
  if (!scenario) throw new Error(`No scenario with id "${scenarioId}" exists.`);

  const world = await getWorld(scenario.worldId);
  const plugin = world ? getWorldDomainPlugin(world.domain) : undefined;

  const initialState = await resolveScenarioState(scenario);
  const config: SimulationConfig = {
    ...scenario.simulationParams,
    seed: seedOverride ?? scenario.simulationParams.seed,
    recordPropertyHistory: plugin?.recordPropertyHistory ?? scenario.simulationParams.recordPropertyHistory,
  };

  const startedAt = Date.now();
  const result = runSimulation(initialState, scenario.environment, config, plugin?.metricDefinitions, plugin?.processStep);
  const durationMs = Date.now() - startedAt;

  const row = await prisma.simulationRun.create({
    data: {
      scenarioId: requireId(scenarioId, "scenarioId"),
      seed: config.seed,
      configJson: JSON.stringify(config),
      resultJson: JSON.stringify(result),
      metricsJson: JSON.stringify(result.metrics),
      durationMs,
    },
  });
  return toRunRecord(row);
}

export async function listRuns(scenarioId: string): Promise<SimulationRunRecord[]> {
  const rows = await prisma.simulationRun.findMany({ where: { scenarioId: requireId(scenarioId, "scenarioId") }, orderBy: { createdAt: "asc" } });
  return rows.map(toRunRecord);
}

export async function getRun(runId: string): Promise<SimulationRunRecord | null> {
  const row = await prisma.simulationRun.findUnique({ where: { id: requireId(runId, "runId") } });
  return row ? toRunRecord(row) : null;
}

export async function getLatestRun(scenarioId: string): Promise<SimulationRunRecord | null> {
  const row = await prisma.simulationRun.findFirst({ where: { scenarioId: requireId(scenarioId, "scenarioId") }, orderBy: { createdAt: "desc" } });
  return row ? toRunRecord(row) : null;
}
