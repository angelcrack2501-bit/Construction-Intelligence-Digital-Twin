"use server";

import { revalidatePath } from "next/cache";
import { createWorld, getWorld, listWorlds, getLatestSnapshot, listSnapshots, getSnapshot, appendSnapshot } from "@/lib/world-engine/persistence";
import { buildGoldenWorldState, GOLDEN_WORLD_DOMAIN } from "@/lib/world-engine/golden-world";
import { buildHydrogenPlantState, HYDROGEN_DOMAIN, HYDROGEN_WORLD_NAME, H2_IDS } from "@/lib/world-engine/domains/hydrogen-plant";
import { handleWorldMessage } from "@/lib/world-engine/world-orchestrator";
import { createWorldScenario, listWorldScenarios, runScenario, listRuns, getRun } from "@/lib/world-engine/scenario";
import { compareRuns } from "@/lib/world-engine/comparison";
import { analyzeComparisonDeterministic, type DeterministicAnalysisResult } from "@/lib/world-engine/ai-analysis";
import { diffWorldStates } from "@/lib/world-engine/diff";
import { addEntity } from "@/lib/world-engine/world-model";
import type { WorldCommand } from "@/lib/world-engine/command";
import { designToWorldEntity } from "@/lib/world-engine/design-bridge";
import { getDesign } from "@/lib/design-engine/versioning";
import { getLatestAssetVersion } from "@/lib/asset-engine/registry";
import type { WorldRecord, WorldSnapshotRecord } from "@/lib/world-engine/types";
import type { WorldEnvironment } from "@/lib/world-engine/environment";
import type { SimulationConfig } from "@/lib/world-engine/simulation";
import type { WorldScenarioRecord, SimulationRunRecord } from "@/lib/world-engine/scenario";
import type { WorldDiffResult } from "@/lib/world-engine/diff";
import type { ScenarioComparisonResult } from "@/lib/world-engine/comparison";

export interface ActionError {
  error: string;
}

export async function listWorldsAction(): Promise<WorldRecord[]> {
  return listWorlds();
}

export type WorldTemplate = "campus" | "hydrogen-plant";

/**
 * Creates a new World from one of the deterministic templates this PoC
 * ships — createWorld() itself (persistence.ts) accepts any WorldState, so
 * this is a UI/product-scope choice ("these are the demos we curated"), not
 * an architectural limit: a third template is one more `case` here, never a
 * new engine.
 */
export async function createWorldAction(name: string, template: WorldTemplate = "campus"): Promise<{ world: WorldRecord; snapshot: WorldSnapshotRecord } | ActionError> {
  if (!name.trim()) return { error: "El mundo necesita un nombre." };
  const [domain, state] = template === "hydrogen-plant" ? [HYDROGEN_DOMAIN, buildHydrogenPlantState()] : [GOLDEN_WORLD_DOMAIN, buildGoldenWorldState()];
  const created = await createWorld(name.trim(), domain, state);
  revalidatePath("/world-studio");
  return created;
}

export interface AxonDemoOutcome {
  world: WorldRecord;
  scenarioNominalId: string;
  scenarioFaultId: string;
  runNominalId: string;
  runFaultId: string;
}

/**
 * One-click AXON/UDES demo seeder: creates the hydrogen plant world AND
 * both pedagogical scenarios (Nominal, Falla Crítica) AND runs both — so
 * opening the resulting world is immediately a fully populated, ready-to-
 * compare demo with zero live setup steps during the actual presentation.
 * Every step here calls the same real functions a user clicking through the
 * UI would call one at a time (createWorld/createWorldScenario/runScenario)
 * — this is a convenience composition, not a special-cased shortcut that
 * skips validation or produces a different kind of world/scenario/run.
 */
export async function seedAxonHydrogenDemoAction(): Promise<AxonDemoOutcome | ActionError> {
  try {
    const { world, snapshot } = await createWorld(`${HYDROGEN_WORLD_NAME} — ${new Date().toLocaleTimeString("es-CO")}`, HYDROGEN_DOMAIN, buildHydrogenPlantState());

    const scenarioNominal = await createWorldScenario(world.id, snapshot.id, "Escenario A — Operación Nominal Estable", [], undefined, {
      steps: 180,
      dt: 1,
      seed: "axon-nominal",
    });
    const scenarioFault = await createWorldScenario(
      world.id,
      snapshot.id,
      "Escenario B — Falla Crítica (Sobrepresión / Fuga en el Electrolizador)",
      [{ intent: "induce_fault", target: H2_IDS.ELECTROLYZER, operation: "set_property", parameters: { key: "fault", value: true } }],
      undefined,
      { steps: 180, dt: 1, seed: "axon-fault" }
    );

    const runNominal = await runScenario(scenarioNominal.id);
    const runFault = await runScenario(scenarioFault.id);

    revalidatePath("/world-studio");
    return {
      world,
      scenarioNominalId: scenarioNominal.id,
      scenarioFaultId: scenarioFault.id,
      runNominalId: runNominal.id,
      runFaultId: runFault.id,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo generar la demo AXON." };
  }
}

export interface WorldWorkspaceData {
  world: WorldRecord;
  latestSnapshot: WorldSnapshotRecord;
  snapshots: WorldSnapshotRecord[];
  scenarios: WorldScenarioRecord[];
}

export async function getWorldWorkspaceAction(worldId: string): Promise<WorldWorkspaceData | ActionError> {
  const world = await getWorld(worldId);
  if (!world) return { error: "No encontré ese mundo." };
  const latestSnapshot = await getLatestSnapshot(worldId);
  if (!latestSnapshot) return { error: "Este mundo no tiene ningún snapshot — estado inválido." };
  const [snapshots, scenarios] = await Promise.all([listSnapshots(worldId), listWorldScenarios(worldId)]);
  return { world, latestSnapshot, snapshots, scenarios };
}

export interface ChatTurnResult {
  answer: string;
  source: "deterministic" | "llm";
  newSnapshot?: WorldSnapshotRecord;
}

export async function sendWorldMessageAction(worldId: string, text: string, lastAnalysis?: DeterministicAnalysisResult): Promise<ChatTurnResult | ActionError> {
  const world = await getWorld(worldId);
  if (!world) return { error: "No encontré ese mundo." };
  const result = await handleWorldMessage(worldId, text, lastAnalysis);
  if (result.newSnapshot) revalidatePath(`/world-studio/${worldId}`);
  return result;
}

export async function createScenarioAction(
  worldId: string,
  baselineSnapshotId: string,
  name: string,
  environment: WorldEnvironment,
  simulationParams: SimulationConfig,
  worldChanges: WorldCommand[] = []
): Promise<WorldScenarioRecord | ActionError> {
  if (!name.trim()) return { error: "El escenario necesita un nombre." };
  try {
    const scenario = await createWorldScenario(worldId, baselineSnapshotId, name.trim(), worldChanges, environment, simulationParams);
    revalidatePath(`/world-studio/${worldId}`);
    return scenario;
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo crear el escenario." };
  }
}

export interface RunScenarioOutcome {
  run: SimulationRunRecord;
}

export async function runScenarioAction(scenarioId: string): Promise<RunScenarioOutcome | ActionError> {
  try {
    const run = await runScenario(scenarioId);
    return { run };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo ejecutar el escenario." };
  }
}

export async function listRunsAction(scenarioId: string): Promise<SimulationRunRecord[]> {
  return listRuns(scenarioId);
}

export interface CompareRunsOutcome {
  comparison: ScenarioComparisonResult;
  analysis: DeterministicAnalysisResult;
}

export async function compareRunsAction(runIdA: string, runIdB: string): Promise<CompareRunsOutcome | ActionError> {
  const [runA, runB] = await Promise.all([getRun(runIdA), getRun(runIdB)]);
  if (!runA || !runB) return { error: "No encontré uno de los dos runs a comparar." };
  const comparison = compareRuns(runA, runB);
  const analysis = analyzeComparisonDeterministic(comparison);
  return { comparison, analysis };
}

export async function explainComparisonAction(analysis: DeterministicAnalysisResult): Promise<ChatTurnResult> {
  return { answer: `${analysis.summary}\n\n${analysis.statements.map((s) => `[${s.confidence}] ${s.text}`).join("\n")}`, source: "deterministic" };
}

export async function diffSnapshotsAction(snapshotIdA: string, snapshotIdB: string): Promise<WorldDiffResult | ActionError> {
  const [a, b] = await Promise.all([getSnapshot(snapshotIdA), getSnapshot(snapshotIdB)]);
  if (!a || !b) return { error: "No encontré uno de los dos snapshots a comparar." };
  return diffWorldStates(a.state, b.state);
}

/**
 * The Design -> World bridge, wired to a real action (MASTER TURBO section
 * 5/11): takes an APPROVED design that already has a real Blender-generated
 * GLB registered (design-studio/actions.ts's generateGeometryAction), and
 * adds it to a World as a real WorldEntity carrying that GLB's path — the
 * next time this world's Scene is rendered, the designed object appears as
 * its own real geometry, not a placeholder. Refuses honestly (never a
 * fabricated entity) when the design hasn't been generated yet.
 */
export async function addDesignToWorldAction(
  worldId: string,
  designId: string,
  position: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 }
): Promise<{ snapshot: WorldSnapshotRecord } | ActionError> {
  const world = await getWorld(worldId);
  if (!world) return { error: "No encontré ese mundo." };
  const design = await getDesign(designId);
  if (!design) return { error: "No encontré ese diseño." };
  const asset = await getLatestAssetVersion(`design-${design.id}`);
  if (!asset) return { error: "Este diseño todavía no tiene un GLB generado — generá el 3D en Design Studio primero." };

  const latest = await getLatestSnapshot(worldId);
  if (!latest) return { error: "Este mundo no tiene ningún snapshot." };

  const entity = designToWorldEntity(design, asset, position);
  try {
    const nextState = addEntity(latest.state, entity);
    const snapshot = await appendSnapshot(worldId, latest.id, nextState, `Diseño agregado: ${design.name}`);
    revalidatePath(`/world-studio/${worldId}`);
    return { snapshot };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo agregar el diseño al mundo — puede que ya esté en este mundo." };
  }
}
