/**
 * Minimal Scenario Engine — the first persisted layer on top of the existing
 * What-If simulation, which until now computed a result and threw it away on
 * page reload (see simulation.ts's header comment).
 *
 * SCOPE, DELIBERATELY SMALL: a Scenario here is exactly "a named, saved
 * TOWER_DELAY simulation run" — it stores the inputs and the computed
 * SimulationResult (frozen at creation time), and can be listed/compared/
 * deleted. It does NOT (yet):
 *   - support any scenario kind other than a tower delay (`kind` exists on
 *     the Prisma model as a forward-looking field, but nothing branches on
 *     it today — there is only one real scenario shape to persist);
 *   - support "activating"/"restoring" a scenario (writing its delay back
 *     into Activity.independentDelayDays so it becomes the new real
 *     baseline) — that's a real, much larger-blast-radius mutation (it would
 *     change every downstream progress number the whole app shows) and is
 *     explicitly left as future work, not attempted here;
 *   - version or branch scenarios off each other.
 * This is intentionally the smallest useful step: "can a user save a
 * simulation, name it, and compare it against another one" — not a general
 * scenario-tree system.
 *
 * Fase 11 addition: an optional `designId` (see prisma/schema.prisma's
 * Scenario model) lets a scenario represent "what if we build according to
 * Design X" — connecting this engine to Design Versioning. Purely additive:
 * omitting it behaves exactly as before.
 */
import { prisma } from "../prisma";
import { simulateTowerDelay, type SimulationResult } from "./simulation";

export interface ScenarioSummary {
  id: string;
  name: string;
  description: string | null;
  towerId: string;
  towerName: string;
  designId: string | null;
  extraDelayDays: number;
  createdAt: string;
  result: SimulationResult;
}

export async function createScenario(input: {
  projectId: string;
  towerId: string;
  name: string;
  description?: string;
  extraDelayDays: number;
  month: number;
  designId?: string;
}): Promise<ScenarioSummary> {
  const result = await simulateTowerDelay(input.towerId, input.extraDelayDays, input.month);
  const row = await prisma.scenario.create({
    data: {
      projectId: input.projectId,
      towerId: input.towerId,
      designId: input.designId,
      name: input.name,
      description: input.description,
      inputJson: JSON.stringify({ extraDelayDays: input.extraDelayDays, month: input.month }),
      resultJson: JSON.stringify(result),
    },
  });
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    towerId: row.towerId,
    towerName: result.towerName,
    designId: row.designId,
    extraDelayDays: input.extraDelayDays,
    createdAt: row.createdAt.toISOString(),
    result,
  };
}

export async function listScenariosForProject(projectId: string): Promise<ScenarioSummary[]> {
  const rows = await prisma.scenario.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } });
  return rows.map((row) => {
    const result = JSON.parse(row.resultJson) as SimulationResult;
    const input = JSON.parse(row.inputJson) as { extraDelayDays: number };
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      towerId: row.towerId,
      towerName: result.towerName,
      designId: row.designId,
      extraDelayDays: input.extraDelayDays,
      createdAt: row.createdAt.toISOString(),
      result,
    };
  });
}

export async function deleteScenario(scenarioId: string): Promise<void> {
  await prisma.scenario.delete({ where: { id: scenarioId } });
}

export interface ScenarioComparison {
  /** The tower's real current schedule, recomputed live (extraDelayDays=0) — not a cached number, so a comparison always reflects the actual present data, even if it's changed since a scenario was saved. */
  currentBaselineCompletionDay: number;
  currentBaselineCompletionDate: string;
  scenarios: {
    id: string;
    name: string;
    extraDelayDays: number;
    completionDay: number;
    completionDate: string;
    /** Days later than the tower's CURRENT real baseline — may differ from the scenario's own stored baseline if the underlying data has moved since it was saved. */
    deltaFromCurrentBaselineDays: number;
  }[];
}

/** Compares one or more saved scenarios for the same tower against each other AND against the tower's current real schedule (recomputed live, never the frozen baseline each scenario cached at save time). */
export async function compareScenarios(towerId: string, scenarioIds: string[], month: number): Promise<ScenarioComparison> {
  const [currentBaseline, rows] = await Promise.all([
    simulateTowerDelay(towerId, 0, month),
    prisma.scenario.findMany({ where: { id: { in: scenarioIds }, towerId } }),
  ]);

  return {
    currentBaselineCompletionDay: currentBaseline.baseline.projectedCompletionDay,
    currentBaselineCompletionDate: currentBaseline.baseline.projectedCompletionDate,
    scenarios: rows.map((row) => {
      const result = JSON.parse(row.resultJson) as SimulationResult;
      const input = JSON.parse(row.inputJson) as { extraDelayDays: number };
      return {
        id: row.id,
        name: row.name,
        extraDelayDays: input.extraDelayDays,
        completionDay: result.simulated.projectedCompletionDay,
        completionDate: result.simulated.projectedCompletionDate,
        deltaFromCurrentBaselineDays: result.simulated.projectedCompletionDay - currentBaseline.baseline.projectedCompletionDay,
      };
    }),
  };
}
