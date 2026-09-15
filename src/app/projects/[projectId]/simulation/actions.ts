"use server";

import { revalidatePath } from "next/cache";
import { simulateTowerDelay, type SimulationResult } from "@/lib/twin/simulation";
import { createScenario, listScenariosForProject, deleteScenario, compareScenarios, type ScenarioSummary, type ScenarioComparison } from "@/lib/twin/scenario";

export async function runSimulationAction(towerId: string, delayDays: number, month: number): Promise<SimulationResult> {
  return simulateTowerDelay(towerId, delayDays, month);
}

export async function saveScenarioAction(
  projectId: string,
  input: { towerId: string; name: string; description?: string; extraDelayDays: number; month: number }
): Promise<ScenarioSummary> {
  const scenario = await createScenario({ projectId, ...input });
  revalidatePath(`/projects/${projectId}/simulation`);
  return scenario;
}

export async function listScenariosAction(projectId: string): Promise<ScenarioSummary[]> {
  return listScenariosForProject(projectId);
}

export async function deleteScenarioAction(projectId: string, scenarioId: string): Promise<void> {
  await deleteScenario(scenarioId);
  revalidatePath(`/projects/${projectId}/simulation`);
}

export async function compareScenariosAction(towerId: string, scenarioIds: string[], month: number): Promise<ScenarioComparison> {
  return compareScenarios(towerId, scenarioIds, month);
}
