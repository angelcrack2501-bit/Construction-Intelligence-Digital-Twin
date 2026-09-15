"use client";

/**
 * "Charts" panel — real-time/historical analysis, hand-rolled SVG (zero new
 * chart-library dependency, consistent with KpiGauge.tsx). Every line and
 * bar is plotted directly from a real, already-persisted SimulationRun's
 * `propertySnapshot` trace or a real ScenarioComparisonResult — there is no
 * synthetic/randomized data anywhere in this file, unlike a generic
 * placeholder dashboard.
 */
import { H2_IDS } from "@/lib/world-engine/domains/hydrogen-plant";
import type { SimulationRunRecord } from "@/lib/world-engine/scenario";
import type { ScenarioComparisonResult } from "@/lib/world-engine/comparison";

const WIDTH = 300;
const HEIGHT = 130;
const PAD = 26;

function pressureSeries(run?: SimulationRunRecord): number[] {
  if (!run) return [];
  return run.result.steps.map((s) => (s.propertySnapshot?.[H2_IDS.TANK]?.pressure_bar as number) ?? 0);
}

function PressureChart({ runA, runB }: { runA?: SimulationRunRecord; runB?: SimulationRunRecord }) {
  const seriesA = pressureSeries(runA);
  const seriesB = pressureSeries(runB);
  const stepCount = Math.max(seriesA.length, seriesB.length, 1);
  const maxY = Math.max(400, ...seriesA, ...seriesB);

  const xScale = (i: number) => PAD + (i / (stepCount - 1 || 1)) * (WIDTH - PAD * 2);
  const yScale = (v: number) => HEIGHT - PAD - (v / maxY) * (HEIGHT - PAD * 2);
  const toPath = (series: number[]) => series.map((v, i) => `${i === 0 ? "M" : "L"} ${xScale(i).toFixed(1)} ${yScale(v).toFixed(1)}`).join(" ");

  if (seriesA.length === 0 && seriesB.length === 0) {
    return <p className="flex h-[130px] items-center justify-center text-[11px] text-slate-500">Ejecuta ambos escenarios para ver la presión en el tiempo.</p>;
  }

  return (
    <div>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full">
        <line x1={PAD} x2={WIDTH - PAD} y1={yScale(300)} y2={yScale(300)} stroke="#eab308" strokeDasharray="3 3" strokeWidth={1} />
        <line x1={PAD} x2={WIDTH - PAD} y1={yScale(350)} y2={yScale(350)} stroke="#ef4444" strokeDasharray="3 3" strokeWidth={1} />
        {seriesA.length > 0 && <path d={toPath(seriesA)} fill="none" stroke="#22d3ee" strokeWidth={2} />}
        {seriesB.length > 0 && <path d={toPath(seriesB)} fill="none" stroke="#f97316" strokeWidth={2} />}
        <line x1={PAD} x2={PAD} y1={PAD - 8} y2={HEIGHT - PAD} stroke="#334155" />
        <line x1={PAD} x2={WIDTH - PAD} y1={HEIGHT - PAD} y2={HEIGHT - PAD} stroke="#334155" />
        <text x={PAD} y={12} fill="#64748b" fontSize={9}>
          Presión del tanque (bar)
        </text>
      </svg>
      <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-slate-400">
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 bg-cyan-400" /> A
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 bg-orange-400" /> B
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 border-t border-dashed border-amber-500" /> Set point (300)
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 border-t border-dashed border-red-500" /> Capacidad (350)
        </span>
      </div>
    </div>
  );
}

function MetricBars({ comparison }: { comparison: ScenarioComparisonResult }) {
  return (
    <div className="space-y-2.5">
      {comparison.metrics.map((m) => {
        const maxAbs = Math.max(Math.abs(m.a ?? 0), Math.abs(m.b ?? 0), 1);
        return (
          <div key={m.name} className="text-[10px]">
            <div className="mb-1 flex justify-between text-slate-400">
              <span className="font-medium text-slate-300">{m.name}</span>
              {m.unit && <span>{m.unit}</span>}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 shrink-0 text-cyan-400">A</span>
              <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
                <div className="h-2 rounded bg-cyan-400" style={{ width: `${(Math.abs(m.a ?? 0) / maxAbs) * 100}%` }} />
              </div>
              <span className="w-14 shrink-0 text-right text-cyan-300">{m.a ?? "—"}</span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="w-3 shrink-0 text-orange-400">B</span>
              <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
                <div className="h-2 rounded bg-orange-400" style={{ width: `${(Math.abs(m.b ?? 0) / maxAbs) * 100}%` }} />
              </div>
              <span className="w-14 shrink-0 text-right text-orange-300">{m.b ?? "—"}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ChartsPanel({ runA, runB, comparison }: { runA?: SimulationRunRecord; runB?: SimulationRunRecord; comparison?: ScenarioComparisonResult }) {
  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/70 p-3 backdrop-blur">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Análisis Comparativo A/B</div>
      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
        <PressureChart runA={runA} runB={runB} />
      </div>
      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Métricas finales</div>
        {comparison ? <MetricBars comparison={comparison} /> : <p className="text-[11px] text-slate-500">Ejecuta &quot;Comparar&quot; para ver las métricas.</p>}
      </div>
    </div>
  );
}
