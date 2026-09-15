/**
 * Scenario Comparison (mission section 16) — every number here comes
 * directly from two real, already-persisted SimulationRun rows. There is no
 * step in this file that invents or estimates a metric; if a metric name
 * exists in one run but not the other, its counterpart is reported as
 * `null`, never silently defaulted to 0 (which would fabricate a
 * comparison that didn't actually happen).
 */
import type { SimulationRunRecord } from "./scenario";
import { diffWorldStates, type WorldDiffResult } from "./diff";
import type { MetricDirection } from "./metrics";

export interface MetricComparison {
  name: string;
  unit?: string;
  a: number | null;
  b: number | null;
  delta: number | null;
  deltaPercent: number | null;
  /** Copied from whichever run's SimulationMetric declared it (metrics.ts's MetricDefinition.betterWhen) — the metric's OWN definition is the only place that knows its direction; undefined here means genuinely undirected, never a guess. */
  betterWhen?: MetricDirection;
}

export interface ScenarioComparisonResult {
  runA: { scenarioId: string; runId: string };
  runB: { scenarioId: string; runId: string };
  metrics: MetricComparison[];
  worldDiff: WorldDiffResult;
}

export function compareRuns(runA: SimulationRunRecord, runB: SimulationRunRecord): ScenarioComparisonResult {
  const metricsA = new Map(runA.metrics.map((m) => [m.name, m]));
  const metricsB = new Map(runB.metrics.map((m) => [m.name, m]));
  const names = new Set([...metricsA.keys(), ...metricsB.keys()]);

  const metrics: MetricComparison[] = [...names].map((name) => {
    const a = metricsA.get(name)?.value ?? null;
    const b = metricsB.get(name)?.value ?? null;
    const unit = metricsA.get(name)?.unit ?? metricsB.get(name)?.unit;
    const betterWhen = metricsA.get(name)?.betterWhen ?? metricsB.get(name)?.betterWhen;
    const delta = a !== null && b !== null ? Math.round((b - a) * 100) / 100 : null;
    const deltaPercent = a !== null && b !== null && a !== 0 ? Math.round(((b - a) / a) * 10000) / 100 : null;
    return { name, unit, a, b, delta, deltaPercent, betterWhen };
  });

  const worldDiff = diffWorldStates(runA.result.finalState, runB.result.finalState);

  return { runA: { scenarioId: runA.scenarioId, runId: runA.id }, runB: { scenarioId: runB.scenarioId, runId: runB.id }, metrics, worldDiff };
}
