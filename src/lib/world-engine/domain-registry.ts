/**
 * Domain Plugin registry — the literal implementation of "World Core +
 * Domain Plugin, no dupliques motores": a domain (a string on `World.domain`)
 * optionally contributes a `ProcessStepFn` and extra `MetricDefinition`s to
 * the ONE generic Simulation Engine (simulation.ts), never a competing
 * engine of its own. A world whose domain isn't registered here (the
 * Golden Campus's "world", "construction", "naval", ...) simply runs with
 * no domain hook at all — agents still walk, zones/sensors still work,
 * exactly as before this registry existed.
 */
import type { ProcessStepFn } from "./simulation";
import type { MetricDefinition } from "./metrics";
import { HYDROGEN_DOMAIN, hydrogenProcessStep, HYDROGEN_METRICS } from "./domains/hydrogen-plant";

export interface WorldDomainPlugin {
  processStep?: ProcessStepFn;
  metricDefinitions?: MetricDefinition[];
  /** Whether this domain's metrics need the per-step property trace (see SimulationConfig.recordPropertyHistory) — most domains (position-driven agents) don't. */
  recordPropertyHistory?: boolean;
}

const REGISTRY: Record<string, WorldDomainPlugin> = {
  [HYDROGEN_DOMAIN]: { processStep: hydrogenProcessStep, metricDefinitions: HYDROGEN_METRICS, recordPropertyHistory: true },
};

export function getWorldDomainPlugin(domain: string): WorldDomainPlugin | undefined {
  return REGISTRY[domain];
}
