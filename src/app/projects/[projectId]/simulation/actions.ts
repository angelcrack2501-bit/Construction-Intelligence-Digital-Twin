"use server";

import { simulateTowerDelay, type SimulationResult } from "@/lib/twin/simulation";

export async function runSimulationAction(towerId: string, delayDays: number, month: number): Promise<SimulationResult> {
  return simulateTowerDelay(towerId, delayDays, month);
}
