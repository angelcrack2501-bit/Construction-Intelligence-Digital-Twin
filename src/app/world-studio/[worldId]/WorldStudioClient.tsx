"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  sendWorldMessageAction,
  createScenarioAction,
  runScenarioAction,
  listRunsAction,
  compareRunsAction,
  diffSnapshotsAction,
  getWorldWorkspaceAction,
  type ChatTurnResult,
} from "../actions";
import { worldStateToScene } from "@/lib/world-engine/world-to-scene";
import { WorldSceneCanvas } from "../WorldSceneCanvas";
import { HydrogenAvatarPanel } from "./HydrogenAvatarPanel";
import { StageHierarchyPanel } from "./StageHierarchyPanel";
import { ChartsPanel } from "./ChartsPanel";
import { KpiGauge, type KpiStatus } from "./KpiGauge";
import { H2_STATUS_LABEL } from "../hydrogen-visual-tokens";
import { HYDROGEN_DOMAIN, H2_IDS } from "@/lib/world-engine/domains/hydrogen-plant";
import type { WorldCommand } from "@/lib/world-engine/command";
import type { WorldRecord, WorldSnapshotRecord, WorldState } from "@/lib/world-engine/types";
import type { WorldScenarioRecord, SimulationRunRecord } from "@/lib/world-engine/scenario";
import type { WorldDiffResult } from "@/lib/world-engine/diff";
import type { ScenarioComparisonResult } from "@/lib/world-engine/comparison";
import type { DeterministicAnalysisResult } from "@/lib/world-engine/ai-analysis";
import type { Weather } from "@/lib/world-engine/environment";

interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

const SPEEDS = [0.25, 0.5, 1, 2, 5, 10];
const CAMPUS_EXAMPLES = ["¿Qué elementos existen en este mundo?", "Crea una variante donde el edificio B esté 10 metros más al norte", "¿Cuál fue la diferencia principal?"];
const HYDROGEN_EXAMPLES = ["¿Qué elementos existen en este mundo?", "¿Cuál fue la diferencia principal?"];

/** Real KPI readouts for the top bar — every value comes straight off `state`, the currently displayed WorldState (baseline or a specific playback step), never a placeholder. */
function useHydrogenKpis(state: WorldState) {
  return useMemo(() => {
    const tank = state.entities.find((e) => e.id === H2_IDS.TANK);
    const electrolyzer = state.entities.find((e) => e.id === H2_IDS.ELECTROLYZER);
    const pressure = (tank?.properties.pressure_bar as number) ?? 0;
    const capacity = (tank?.properties.capacity_bar as number) ?? 350;
    const flow = (electrolyzer?.properties.output_flow_kg_step as number) ?? 0;
    const temp = (electrolyzer?.properties.temperature_c as number) ?? 45;
    const tankStatus = (tank?.properties.status as string) ?? "nominal";
    const overallStatus: KpiStatus = tankStatus === "critical" ? "critical" : tankStatus === "venting" || tankStatus === "warning" ? "warning" : "nominal";
    return {
      pressure: { value: `${pressure}`, percent: (pressure / capacity) * 100, status: (tankStatus === "critical" ? "critical" : tankStatus === "venting" || tankStatus === "warning" ? "warning" : "nominal") as KpiStatus, caption: `${pressure} / ${capacity} bar` },
      flow: { value: `${flow}`, percent: Math.min(100, (flow / 40) * 100), status: (flow > 20 ? "critical" : flow > 5 ? "warning" : "nominal") as KpiStatus, caption: `${flow} kg/paso` },
      temp: { value: `${temp}°`, percent: ((temp - 20) / (90 - 20)) * 100, status: (temp >= 75 ? "critical" : temp >= 55 ? "warning" : "nominal") as KpiStatus, caption: `${temp}°C` },
      overall: { status: overallStatus, label: H2_STATUS_LABEL[tankStatus] ?? tankStatus },
    };
  }, [state]);
}

export function WorldStudioClient({
  world,
  initialSnapshot,
  initialScenarios,
}: {
  world: WorldRecord;
  initialSnapshot: WorldSnapshotRecord;
  initialScenarios: WorldScenarioRecord[];
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastAnalysis, setLastAnalysis] = useState<DeterministicAnalysisResult | undefined>(undefined);

  const isHydrogenPlant = world.domain === HYDROGEN_DOMAIN;

  const [scenarios, setScenarios] = useState(initialScenarios);
  const [scenarioName, setScenarioName] = useState("");
  const [weather, setWeather] = useState<Weather>("clear");
  const [induceFault, setInduceFault] = useState(false);
  const [steps, setSteps] = useState(isHydrogenPlant ? 180 : 120);

  const [runsByScenario, setRunsByScenario] = useState<Record<string, SimulationRunRecord[]>>({});
  const [runningId, setRunningId] = useState<string | null>(null);

  const [runAId, setRunAId] = useState<string>("");
  const [runBId, setRunBId] = useState<string>("");
  const [comparison, setComparison] = useState<ScenarioComparisonResult | null>(null);

  const [diffResult, setDiffResult] = useState<WorldDiffResult | null>(null);

  const [playbackRun, setPlaybackRun] = useState<SimulationRunRecord | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playStep, setPlayStep] = useState(0);
  const [speed, setSpeed] = useState(1);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const displayedState: WorldState = useMemo(() => {
    if (!playbackRun || playStep === 0) return snapshot.state;
    const trace = playbackRun.result.steps[playStep - 1];
    if (!trace) return snapshot.state;
    // Two independent kinds of per-step change a domain can produce:
    // agents.ts moves things (agentPositions), process-plant domains like
    // hydrogen-plant.ts evolve properties in place (propertySnapshot, only
    // present when the domain plugin set recordPropertyHistory). Both are
    // read here so playback is correct for either kind of entity.
    return {
      entities: snapshot.state.entities.map((e) => ({
        ...e,
        position: trace.agentPositions[e.id] ?? e.position,
        properties: trace.propertySnapshot?.[e.id] ?? e.properties,
      })),
    };
  }, [snapshot, playbackRun, playStep]);

  const scene = useMemo(() => worldStateToScene(displayedState, world.name, world.domain), [displayedState, world]);
  const kpis = useHydrogenKpis(displayedState);

  const runA = useMemo(() => Object.values(runsByScenario).flat().find((r) => r.id === runAId), [runsByScenario, runAId]);
  const runB = useMemo(() => Object.values(runsByScenario).flat().find((r) => r.id === runBId), [runsByScenario, runBId]);

  useEffect(() => {
    if (!playing || !playbackRun) return;
    const intervalMs = Math.max(30, (playbackRun.config.dt * 1000) / speed);
    timerRef.current = setInterval(() => {
      setPlayStep((s) => {
        if (s >= playbackRun.result.steps.length) {
          setPlaying(false);
          return s;
        }
        return s + 1;
      });
    }, intervalMs);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [playing, playbackRun, speed]);

  async function submit(text?: string) {
    const message = (text ?? input).trim();
    if (!message || loading) return;
    setLoading(true);
    setInput("");
    setTurns((prev) => [...prev, { role: "user", text: message }]);
    try {
      const result = await sendWorldMessageAction(world.id, message, lastAnalysis);
      if ("error" in result) {
        setTurns((prev) => [...prev, { role: "assistant", text: result.error }]);
        return;
      }
      const r = result as ChatTurnResult;
      if (r.newSnapshot) setSnapshot(r.newSnapshot);
      setTurns((prev) => [...prev, { role: "assistant", text: r.answer }]);
    } finally {
      setLoading(false);
    }
  }

  async function createScenario() {
    if (!scenarioName.trim()) return;
    const worldChanges: WorldCommand[] = isHydrogenPlant && induceFault
      ? [{ intent: "induce_fault", target: H2_IDS.ELECTROLYZER, operation: "set_property", parameters: { key: "fault", value: true } }]
      : [];
    const result = await createScenarioAction(
      world.id,
      snapshot.id,
      scenarioName,
      { weather, visibility: weather === "rain" ? 0.6 : weather === "fog" ? 0.4 : 1, temperature: 20, timeOfDay: 12 },
      { steps, dt: 1, seed: `${scenarioName}-${Date.now()}` },
      worldChanges
    );
    if (!("error" in result)) {
      setScenarios((prev) => [...prev, result]);
      setScenarioName("");
    }
  }

  async function runOne(scenarioId: string) {
    setRunningId(scenarioId);
    try {
      const result = await runScenarioAction(scenarioId);
      if (!("error" in result)) {
        setRunsByScenario((prev) => ({ ...prev, [scenarioId]: [...(prev[scenarioId] ?? []), result.run] }));
      }
    } finally {
      setRunningId(null);
    }
  }

  async function loadRuns(scenarioId: string) {
    const runs = await listRunsAction(scenarioId);
    setRunsByScenario((prev) => ({ ...prev, [scenarioId]: runs }));
  }

  async function compare() {
    if (!runAId || !runBId) return;
    const result = await compareRunsAction(runAId, runBId);
    if (!("error" in result)) {
      setComparison(result.comparison);
      setLastAnalysis(result.analysis);
      setTurns((prev) => [...prev, { role: "assistant", text: `Comparación lista. ${result.analysis.summary}` }]);
    }
  }

  function startPlayback(run: SimulationRunRecord) {
    setPlaybackRun(run);
    setPlayStep(0);
    setPlaying(false);
  }

  const allRuns = Object.values(runsByScenario).flat();
  const selectedEntity = selectedId ? displayedState.entities.find((e) => e.id === selectedId) : null;

  return (
    <div className={isHydrogenPlant ? "min-h-screen bg-[#0a0e1a] text-slate-100" : "min-h-screen bg-[#f4f5f7]"}>
      {/* ── Top bar ─────────────────────────────────────────────────────── */}
      <header className={`flex flex-wrap items-center justify-between gap-4 border-b px-6 py-3 ${isHydrogenPlant ? "border-slate-800 bg-slate-950/70 backdrop-blur" : "border-slate-200"}`}>
        <div>
          <Link href="/world-studio" className={`text-[11px] font-medium ${isHydrogenPlant ? "text-slate-500 hover:text-slate-300" : "text-slate-400 hover:text-slate-600"}`}>
            ← Todos los mundos
          </Link>
          <h1 className={`mt-0.5 text-base font-semibold ${isHydrogenPlant ? "text-white" : "text-slate-900"}`}>{world.name}</h1>
          <p className={`text-[11px] ${isHydrogenPlant ? "text-slate-400" : "text-slate-500"}`}>
            World Studio · versión {snapshot.version} · dominio: {world.domain}
          </p>
        </div>
        {isHydrogenPlant && (
          <div className="flex gap-3">
            <KpiGauge label="Presión Tanque" value={`${kpis.pressure.value}`} percent={kpis.pressure.percent} status={kpis.pressure.status} caption={kpis.pressure.caption} />
            <KpiGauge label="Caudal H2" value={`${kpis.flow.value}`} percent={kpis.flow.percent} status={kpis.flow.status} caption={kpis.flow.caption} />
            <KpiGauge label="Temp. Pila" value={`${kpis.temp.value}`} percent={kpis.temp.percent} status={kpis.temp.status} caption={kpis.temp.caption} />
            <KpiGauge label="Estado Planta" value={kpis.overall.status === "nominal" ? "OK" : "!"} percent={100} status={kpis.overall.status} caption={kpis.overall.label} />
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-[220px_1fr_300px]">
        {/* ── Left: Stage Hierarchy ─────────────────────────────────────── */}
        <div className="order-2 lg:order-1 lg:row-span-2" style={{ minHeight: isHydrogenPlant ? 560 : undefined }}>
          {isHydrogenPlant ? (
            <StageHierarchyPanel entities={displayedState.entities} selectedId={selectedId} onSelect={setSelectedId} />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Entidades</div>
              <div className="space-y-1">
                {displayedState.entities.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => setSelectedId(e.id)}
                    className={`block w-full truncate rounded px-2 py-1 text-left text-xs ${selectedId === e.id ? "bg-amber-100 text-amber-800" : "text-slate-600 hover:bg-slate-50"}`}
                  >
                    {e.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Center: 3D viewer with floating overlays ───────────────────── */}
        <div className="relative order-1 lg:order-2" style={{ height: isHydrogenPlant ? 560 : 420 }}>
          <WorldSceneCanvas scene={scene} selectedId={selectedId} onSelect={setSelectedId} />

          {isHydrogenPlant && (
            <div className="pointer-events-none absolute left-3 top-3 w-[300px] max-w-[80%]">
              <div className="pointer-events-auto">
                <HydrogenAvatarPanel state={displayedState} />
              </div>
            </div>
          )}

          {selectedEntity && (
            <div className="absolute bottom-3 right-3 w-64 rounded-lg border border-slate-800 bg-slate-950/90 p-3 text-xs text-slate-300 backdrop-blur">
              <div className="font-semibold text-white">{selectedEntity.name}</div>
              <div className="mt-0.5 text-slate-400">
                {selectedEntity.type} · ({selectedEntity.position.x.toFixed(1)}, {selectedEntity.position.y.toFixed(1)}, {selectedEntity.position.z.toFixed(1)})
              </div>
              {Object.keys(selectedEntity.properties).length > 0 && (
                <div className="mt-1.5 space-y-0.5 border-t border-slate-800 pt-1.5">
                  {Object.entries(selectedEntity.properties).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2">
                      <span className="text-slate-500">{k}</span>
                      <span className="text-slate-200">{String(v)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {playbackRun && (
            <div className={`absolute bottom-3 left-3 right-3 ${selectedEntity ? "mr-[17rem]" : ""} flex flex-wrap items-center gap-3 rounded-lg border p-2.5 text-xs backdrop-blur ${isHydrogenPlant ? "border-slate-800 bg-slate-950/90 text-slate-200" : "border-slate-200 bg-white/95"}`}>
              <button onClick={() => setPlaying((p) => !p)} className={`rounded px-3 py-1.5 font-semibold text-white ${isHydrogenPlant ? "bg-teal-600 hover:bg-teal-500" : "bg-slate-800"}`}>
                {playing ? "⏸ Pause" : "▶ Play"}
              </button>
              <button
                onClick={() => {
                  setPlaying(false);
                  setPlayStep(0);
                }}
                className={`rounded px-3 py-1.5 font-medium ${isHydrogenPlant ? "bg-slate-800 text-slate-300 hover:bg-slate-700" : "bg-slate-100 text-slate-600"}`}
              >
                ↻ Restart
              </button>
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className={`rounded border px-2 py-1 ${isHydrogenPlant ? "border-slate-700 bg-slate-900 text-slate-200" : "border-slate-300"}`}>
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s}x
                  </option>
                ))}
              </select>
              <input
                type="range"
                min={0}
                max={playbackRun.result.steps.length}
                value={playStep}
                onChange={(e) => setPlayStep(Number(e.target.value))}
                className="min-w-[120px] flex-1 accent-teal-500"
              />
              <span className="tabular-nums text-slate-400">
                paso {playStep}/{playbackRun.result.steps.length}
              </span>
            </div>
          )}
        </div>

        {/* ── Right: Charts ───────────────────────────────────────────────── */}
        <div className="order-3 lg:row-span-2" style={{ minHeight: isHydrogenPlant ? 560 : undefined }}>
          {isHydrogenPlant ? (
            <ChartsPanel runA={runA} runB={runB} comparison={comparison ?? undefined} />
          ) : (
            comparison && (
              <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Métricas</div>
                <table className="w-full text-left">
                  <tbody>
                    {comparison.metrics.map((m) => (
                      <tr key={m.name}>
                        <td className="py-0.5 pr-2">{m.name}</td>
                        <td>{m.a ?? "—"}</td>
                        <td>{m.b ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </div>

      {/* ── Bottom: Chat + Scenarios + Comparison controls ─────────────────── */}
      <div className={`grid grid-cols-1 gap-4 px-4 pb-4 lg:grid-cols-3`}>
        <div className={`flex flex-col rounded-xl border ${isHydrogenPlant ? "border-slate-800 bg-slate-900/60" : "border-slate-200 bg-white"}`}>
          <div className="flex-1 space-y-2 overflow-y-auto p-3" style={{ maxHeight: 260 }}>
            {turns.length === 0 && (
              <div className="flex flex-col gap-1.5">
                {(isHydrogenPlant ? HYDROGEN_EXAMPLES : CAMPUS_EXAMPLES).map((ex) => (
                  <button
                    key={ex}
                    onClick={() => submit(ex)}
                    className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium ${isHydrogenPlant ? "border-slate-700 text-slate-300 hover:bg-slate-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                  >
                    {ex}
                  </button>
                ))}
              </div>
            )}
            {turns.map((t, i) => (
              <div
                key={i}
                className={`whitespace-pre-wrap rounded-lg px-3 py-2 text-xs ${
                  t.role === "user" ? "ml-6 bg-teal-600 text-white" : isHydrogenPlant ? "mr-6 bg-slate-800 text-slate-200" : "mr-6 bg-slate-100 text-slate-700"
                }`}
              >
                {t.text}
              </div>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className={`flex gap-2 border-t p-3 ${isHydrogenPlant ? "border-slate-800" : "border-slate-200"}`}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Habla con el mundo…"
              className={`flex-1 rounded-lg border px-3 py-2 text-xs focus:outline-none ${isHydrogenPlant ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-teal-500" : "border-slate-300 focus:border-amber-500"}`}
            />
            <button type="submit" disabled={loading} className="rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-500 disabled:opacity-50">
              {loading ? "…" : "Enviar"}
            </button>
          </form>
        </div>

        <div className={`rounded-xl border p-4 ${isHydrogenPlant ? "border-slate-800 bg-slate-900/60" : "border-slate-200 bg-white"}`}>
          <h2 className={`mb-3 text-xs font-semibold uppercase tracking-wide ${isHydrogenPlant ? "text-slate-400" : "text-slate-400"}`}>Escenarios</h2>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              placeholder="Nombre del escenario"
              className={`flex-1 rounded border px-2 py-1.5 text-xs ${isHydrogenPlant ? "border-slate-700 bg-slate-950 text-slate-100" : "border-slate-300"}`}
            />
            {isHydrogenPlant ? (
              <label className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-300">
                <input type="checkbox" checked={induceFault} onChange={(e) => setInduceFault(e.target.checked)} />
                Inducir falla (sobrepresión)
              </label>
            ) : (
              <select value={weather} onChange={(e) => setWeather(e.target.value as Weather)} className="rounded border border-slate-300 px-2 py-1.5 text-xs">
                <option value="clear">Despejado</option>
                <option value="rain">Lluvia</option>
                <option value="fog">Niebla</option>
              </select>
            )}
            <input
              type="number"
              value={steps}
              onChange={(e) => setSteps(Number(e.target.value))}
              className={`w-20 rounded border px-2 py-1.5 text-xs ${isHydrogenPlant ? "border-slate-700 bg-slate-950 text-slate-100" : "border-slate-300"}`}
            />
            <button onClick={createScenario} className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">
              Crear
            </button>
          </div>
          <div className="max-h-[180px] space-y-2 overflow-y-auto">
            {scenarios.map((s) => (
              <div key={s.id} className={`rounded-lg border p-2 text-xs ${isHydrogenPlant ? "border-slate-800" : "border-slate-100"}`}>
                <div className="flex items-center justify-between">
                  <span className={`font-medium ${isHydrogenPlant ? "text-slate-200" : "text-slate-700"}`}>
                    {s.name} <span className="text-slate-500">({isHydrogenPlant ? `${s.worldChanges.length} cambio(s)` : s.environment.weather}, {s.simulationParams.steps} pasos)</span>
                  </span>
                  <div className="flex gap-2">
                    <button onClick={() => runOne(s.id)} disabled={runningId === s.id} className="rounded bg-indigo-600 px-2 py-1 text-white disabled:opacity-50">
                      {runningId === s.id ? "Ejecutando…" : "Ejecutar"}
                    </button>
                    <button onClick={() => loadRuns(s.id)} className={`rounded px-2 py-1 ${isHydrogenPlant ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-600"}`}>
                      Ver runs
                    </button>
                  </div>
                </div>
                {(runsByScenario[s.id] ?? []).length > 0 && (
                  <ul className="mt-2 space-y-1 text-[11px] text-slate-500">
                    {runsByScenario[s.id].map((r) => (
                      <li key={r.id} className="flex items-center justify-between">
                        <span>
                          run {r.id.slice(-6)} · {r.durationMs}ms ·{" "}
                          {isHydrogenPlant
                            ? `presión máx=${r.metrics.find((m) => m.name === "maxTankPressure")?.value} bar`
                            : `completionRate=${r.metrics.find((m) => m.name === "completionRate")?.value}`}
                        </span>
                        <button onClick={() => startPlayback(r)} className="text-teal-500 hover:underline">
                          Reproducir
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {scenarios.length === 0 && <p className="text-xs text-slate-500">Sin escenarios todavía.</p>}
          </div>
        </div>

        <div className={`rounded-xl border p-4 ${isHydrogenPlant ? "border-slate-800 bg-slate-900/60" : "border-slate-200 bg-white"}`}>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Comparación</h2>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
            <select value={runAId} onChange={(e) => setRunAId(e.target.value)} className={`rounded border px-2 py-1.5 ${isHydrogenPlant ? "border-slate-700 bg-slate-950 text-slate-100" : "border-slate-300"}`}>
              <option value="">Run A…</option>
              {allRuns.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id.slice(-6)} ({r.seed})
                </option>
              ))}
            </select>
            <select value={runBId} onChange={(e) => setRunBId(e.target.value)} className={`rounded border px-2 py-1.5 ${isHydrogenPlant ? "border-slate-700 bg-slate-950 text-slate-100" : "border-slate-300"}`}>
              <option value="">Run B…</option>
              {allRuns.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id.slice(-6)} ({r.seed})
                </option>
              ))}
            </select>
            <button onClick={compare} className="rounded bg-teal-600 px-3 py-1.5 font-semibold text-white hover:bg-teal-500">
              Comparar
            </button>
          </div>
          {comparison && !isHydrogenPlant && (
            <div className="space-y-2 text-xs">
              {comparison.worldDiff.changes.length > 0 && (
                <div className="rounded bg-slate-50 p-2">
                  <div className="mb-1 font-semibold text-slate-500">Diff del mundo (A vs B):</div>
                  <ul className="space-y-0.5">
                    {comparison.worldDiff.changes.map((c, i) => (
                      <li key={i}>
                        <span className="font-medium">{c.type}</span> — {c.entityName}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          {isHydrogenPlant && comparison && comparison.worldDiff.changes.length > 0 && (
            <div className="rounded bg-slate-950/60 p-2 text-xs text-slate-300">
              <div className="mb-1 font-semibold text-slate-500">Diff del mundo (A vs B):</div>
              <ul className="space-y-0.5">
                {comparison.worldDiff.changes.map((c, i) => (
                  <li key={i}>
                    <span className="font-medium text-slate-200">{c.type}</span> — {c.entityName}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {diffResult && (
        <div className={`mx-4 mb-4 rounded-xl border p-4 text-xs ${isHydrogenPlant ? "border-slate-800 bg-slate-900/60 text-slate-300" : "border-slate-200 bg-white"}`}>
          <h2 className="mb-2 font-semibold uppercase tracking-wide text-slate-400">Diff de versiones</h2>
          {diffResult.changes.length === 0 ? (
            <p className="text-slate-500">Sin cambios.</p>
          ) : (
            <ul className="space-y-1">
              {diffResult.changes.map((c, i) => (
                <li key={i}>
                  <span className="font-medium">{c.type}</span> — {c.entityName} — {JSON.stringify(c.details)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="mx-4 mb-4">
        <SnapshotHistory worldId={world.id} setDiffResult={setDiffResult} dark={isHydrogenPlant} />
      </div>
    </div>
  );
}

function SnapshotHistory({ worldId, setDiffResult, dark }: { worldId: string; setDiffResult: (d: WorldDiffResult) => void; dark: boolean }) {
  const [snaps, setSnaps] = useState<WorldSnapshotRecord[] | null>(null);
  const [a, setA] = useState("");
  const [b, setB] = useState("");

  async function load() {
    // getWorldWorkspaceAction returns snapshots too — reused here to avoid a bespoke listSnapshotsAction just for this small panel
    const data = await getWorldWorkspaceAction(worldId);
    if (!("error" in data)) setSnaps(data.snapshots);
  }

  async function runDiff() {
    if (!a || !b) return;
    const result = await diffSnapshotsAction(a, b);
    if (!("error" in result)) setDiffResult(result);
  }

  return (
    <div className={`rounded-xl border p-4 text-xs ${dark ? "border-slate-800 bg-slate-900/60 text-slate-300" : "border-slate-200 bg-white"}`}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold uppercase tracking-wide text-slate-400">Historial de versiones (Ver diff)</h2>
        <button onClick={load} className="text-teal-500 hover:underline">
          Cargar versiones
        </button>
      </div>
      {snaps && (
        <div className="flex flex-wrap items-center gap-2">
          <select value={a} onChange={(e) => setA(e.target.value)} className={`rounded border px-2 py-1 ${dark ? "border-slate-700 bg-slate-950 text-slate-100" : "border-slate-300"}`}>
            <option value="">v A…</option>
            {snaps.map((s) => (
              <option key={s.id} value={s.id}>
                v{s.version}
              </option>
            ))}
          </select>
          <select value={b} onChange={(e) => setB(e.target.value)} className={`rounded border px-2 py-1 ${dark ? "border-slate-700 bg-slate-950 text-slate-100" : "border-slate-300"}`}>
            <option value="">v B…</option>
            {snaps.map((s) => (
              <option key={s.id} value={s.id}>
                v{s.version}
              </option>
            ))}
          </select>
          <button onClick={runDiff} className="rounded bg-teal-600 px-3 py-1 font-semibold text-white hover:bg-teal-500">
            Ver diff
          </button>
        </div>
      )}
    </div>
  );
}
