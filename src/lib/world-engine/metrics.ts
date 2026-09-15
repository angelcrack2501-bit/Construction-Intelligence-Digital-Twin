/**
 * Metrics Engine (mission section 15) — generic, extensible via
 * configuration (a `MetricDefinition[]` list), never hardcoded to one
 * domain's vocabulary. `DEFAULT_METRICS` covers the mission's own named
 * examples (distanceTravelled/timeToDestination/eventsTriggered/
 * completionRate/failures); a caller can pass additional definitions to
 * `computeMetrics` without touching this file — that IS "agregar métricas
 * mediante configuración."
 */
import type { SimulationEvent } from "./events";
import type { WorldState } from "./types";
import type { SimulationStepTrace } from "./simulation";

/**
 * Whether a lower or higher value is the "better" outcome for this metric —
 * declared ONCE, here, by whoever defines the metric (the only place that
 * actually knows the domain semantics: a HYDROGEN_METRICS author knows a
 * lower `maxTankPressure` is safer, DEFAULT_METRICS' author knows a higher
 * `completionRate` is better). Absent/undefined means genuinely neutral or
 * ambiguous (e.g. a metric using -1 as a sentinel for "never happened," like
 * `reliefActivatedAtStep`, where neither direction is honestly labelable) —
 * ai-analysis.ts must never guess a direction a definition didn't declare.
 */
export type MetricDirection = "lower" | "higher";

export interface SimulationMetric {
  name: string;
  value: number;
  unit?: string;
  betterWhen?: MetricDirection;
}

/** Per-agent outcome the Simulation Engine records while it runs — the raw material every metric is actually computed from, never re-derived by guessing from final positions alone. */
export interface AgentRunStat {
  entityId: string;
  distanceTravelled: number;
  arrivedAtStep: number | null;
  arrivedAtTime: number | null;
}

export interface MetricComputationContext {
  agentStats: AgentRunStat[];
  events: SimulationEvent[];
  totalSteps: number;
  dt: number;
  /** The world's state at the end of the run — for a metric that reads a final property value (e.g. "finalTankPressure") rather than anything agent-shaped. Always present in practice (simulation.ts always passes it); optional here only so a test can build a minimal context without constructing a full WorldState. */
  finalState?: WorldState;
  /** The full per-step trace, including `propertySnapshot` when the run was configured with `recordPropertyHistory` — what a domain metric (e.g. "timeToRelief") walks to find the step where some property first crossed a threshold. */
  steps?: SimulationStepTrace[];
}

export interface MetricDefinition {
  name: string;
  unit?: string;
  betterWhen?: MetricDirection;
  compute(ctx: MetricComputationContext): number;
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

export const DEFAULT_METRICS: MetricDefinition[] = [
  { name: "distanceTravelled", unit: "m", compute: (ctx) => round2(sum(ctx.agentStats.map((a) => a.distanceTravelled))) },
  {
    name: "timeToDestination",
    unit: "s",
    betterWhen: "lower",
    compute: (ctx) => {
      const arrivedTimes = ctx.agentStats.map((a) => a.arrivedAtTime).filter((t): t is number => t !== null);
      return arrivedTimes.length === 0 ? 0 : round2(sum(arrivedTimes) / arrivedTimes.length);
    },
  },
  { name: "eventsTriggered", compute: (ctx) => ctx.events.length },
  {
    name: "completionRate",
    betterWhen: "higher",
    compute: (ctx) => (ctx.agentStats.length === 0 ? 0 : round2(ctx.agentStats.filter((a) => a.arrivedAtStep !== null).length / ctx.agentStats.length)),
  },
  { name: "failures", betterWhen: "lower", compute: (ctx) => ctx.agentStats.filter((a) => a.arrivedAtStep === null).length },
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeMetrics(ctx: MetricComputationContext, definitions: MetricDefinition[] = DEFAULT_METRICS): SimulationMetric[] {
  return definitions.map((def) => ({ name: def.name, value: def.compute(ctx), unit: def.unit, betterWhen: def.betterWhen }));
}
