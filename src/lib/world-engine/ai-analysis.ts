/**
 * AI Analysis (mission section 17) — turns a real ScenarioComparisonResult
 * into statements explicitly tagged OBSERVED / DERIVED / ASSUMED / UNKNOWN,
 * exactly the distinction the mission's own example demands. This is the
 * DETERMINISTIC implementation — the real, working default, same
 * "deterministic first, LLM as an optional future enhancement behind the
 * identical interface" pattern as DeterministicOrchestrator
 * (src/lib/twin/ai-orchestrator.ts) and DeterministicReferenceAnalyzer
 * (design-engine/reference.ts). It is NOT a stand-in waiting to be replaced:
 * every OBSERVED statement is a direct readout of a real metric delta, every
 * DERIVED statement only fires when a corresponding WorldDiff change
 * actually exists to point at (never inventing a cause), and the analysis
 * is honest that it does not know whether its findings generalize.
 */
import type { ScenarioComparisonResult, MetricComparison } from "./comparison";
import type { AnalysisConfidence, AnalysisStatement } from "./llm-provider";

export interface DeterministicAnalysisResult {
  /** Always "deterministic" here — this function has no LLM path of its own. A future LLM-backed analysis would be a genuinely separate result (see llm-provider.ts's LLMProvider.analyzeSimulation), never this function relabeled. */
  source: "deterministic";
  summary: string;
  statements: AnalysisStatement[];
}

function describeDelta(m: MetricComparison): string {
  const unit = m.unit ?? "";
  if (m.a === null || m.b === null) return `${m.name}: valor no disponible en uno de los dos escenarios (A=${m.a ?? "—"}${unit}, B=${m.b ?? "—"}${unit}).`;
  const sign = m.delta! > 0 ? "+" : "";
  const pct = m.deltaPercent !== null ? ` (${m.deltaPercent > 0 ? "+" : ""}${m.deltaPercent}%)` : "";
  // The metric's OWN definition (metrics.ts's MetricDefinition.betterWhen,
  // carried here via comparison.ts) is the only source of truth for
  // direction — this file never guesses from the metric's name. A metric
  // with no declared direction (e.g. a sentinel-valued one like
  // reliefActivatedAtStep) gets no "(mejora)/(empeora)" qualifier at all,
  // which is the honest choice: a wrong qualifier is worse than none.
  let qualifier = "";
  if (m.delta !== 0 && m.betterWhen) {
    const improved = m.betterWhen === "lower" ? m.delta! < 0 : m.delta! > 0;
    qualifier = improved ? " (mejora)" : " (empeora)";
  }
  return `${m.name}: A=${m.a}${unit}, B=${m.b}${unit}, Δ=${sign}${m.delta}${unit}${pct}${qualifier}.`;
}

/**
 * The real, deterministic analysis engine. Never invents a number that
 * isn't in `comparison` — every OBSERVED statement quotes values already
 * present in comparison.metrics/worldDiff.
 */
export function analyzeComparisonDeterministic(comparison: ScenarioComparisonResult): DeterministicAnalysisResult {
  const statements: AnalysisStatement[] = [];
  const changedMetrics = comparison.metrics.filter((m) => m.delta !== null && m.delta !== 0);

  for (const m of changedMetrics) {
    statements.push({ confidence: "OBSERVED", text: describeDelta(m) });
  }

  const unavailableMetrics = comparison.metrics.filter((m) => m.a === null || m.b === null);
  for (const m of unavailableMetrics) {
    statements.push({ confidence: "UNKNOWN", text: `No se puede comparar "${m.name}" — solo existe en uno de los dos escenarios.` });
  }

  // DERIVED: only claim a cause when the world diff actually contains a
  // change that plausibly explains an observed metric shift — otherwise
  // this would be exactly the kind of invented causality the mission
  // forbids ("nunca inventar resultados").
  const movedEntities = comparison.worldDiff.changes.filter((c) => c.type === "MOVED");
  const propertyChanges = comparison.worldDiff.changes.filter((c) => c.type === "PROPERTY_CHANGED");
  if (movedEntities.length > 0 && changedMetrics.length > 0) {
    const names = movedEntities.map((c) => c.entityName).join(", ");
    statements.push({
      confidence: "DERIVED",
      text: `El cambio de posición de ${names} coincide con ${changedMetrics.length} diferencia(s) de métricas — consistente con una relación causal, aunque esta comparación por sí sola no la demuestra de forma aislada.`,
    });
  }
  if (propertyChanges.length > 0 && changedMetrics.length > 0 && movedEntities.length === 0) {
    const names = propertyChanges.map((c) => c.entityName).join(", ");
    statements.push({
      confidence: "DERIVED",
      text: `El cambio de propiedades de ${names} coincide con ${changedMetrics.length} diferencia(s) de métricas.`,
    });
  }

  if (changedMetrics.length === 0 && unavailableMetrics.length === 0) {
    statements.push({ confidence: "OBSERVED", text: "Ninguna métrica cambió entre los dos escenarios — resultados idénticos." });
  }

  statements.push({
    confidence: "UNKNOWN",
    text: "Se desconoce si este comportamiento se generaliza fuera de las condiciones específicas probadas en esta comparación (mismo seed, mismos parámetros salvo lo indicado).",
  });

  const observedCount = statements.filter((s) => s.confidence === "OBSERVED").length;
  const summary =
    changedMetrics.length > 0
      ? `Se compararon ${comparison.metrics.length} métrica(s); ${changedMetrics.length} mostraron una diferencia real entre los escenarios A y B.`
      : `Se compararon ${comparison.metrics.length} métrica(s); ninguna cambió entre los escenarios A y B.`;

  return { source: "deterministic", summary: `${summary} (${observedCount} observación(es) directas)`, statements };
}

export type { AnalysisConfidence };
