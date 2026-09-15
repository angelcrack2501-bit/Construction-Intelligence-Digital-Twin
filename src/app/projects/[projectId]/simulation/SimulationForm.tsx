"use client";

import { useState } from "react";
import { runSimulationAction, saveScenarioAction, deleteScenarioAction, compareScenariosAction } from "./actions";
import type { SimulationResult } from "@/lib/twin/simulation";
import type { ScenarioSummary, ScenarioComparison } from "@/lib/twin/scenario";
import { SimulationBadge } from "@/components/badges";
import { formatUsd } from "@/lib/twin/format";

interface TowerOption {
  id: string;
  name: string;
}

export function SimulationForm({
  projectId,
  towers,
  month,
  initialScenarios,
}: {
  projectId: string;
  towers: TowerOption[];
  month: number;
  initialScenarios: ScenarioSummary[];
}) {
  const [towerId, setTowerId] = useState(towers[0]?.id ?? "");
  const [delayDays, setDelayDays] = useState(15);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [loading, setLoading] = useState(false);

  const [scenarios, setScenarios] = useState<ScenarioSummary[]>(initialScenarios);
  const [scenarioName, setScenarioName] = useState("");
  const [saving, setSaving] = useState(false);
  const [selectedForCompare, setSelectedForCompare] = useState<Set<string>>(new Set());
  const [comparison, setComparison] = useState<ScenarioComparison | null>(null);
  const [comparing, setComparing] = useState(false);

  async function run() {
    if (!towerId) return;
    setLoading(true);
    try {
      const res = await runSimulationAction(towerId, delayDays, month);
      setResult(res);
    } finally {
      setLoading(false);
    }
  }

  async function saveScenario() {
    if (!towerId || !result) return;
    setSaving(true);
    try {
      const name = scenarioName.trim() || `${result.towerName} +${delayDays}d`;
      const scenario = await saveScenarioAction(projectId, { towerId, name, extraDelayDays: delayDays, month });
      setScenarios((prev) => [scenario, ...prev]);
      setScenarioName("");
    } finally {
      setSaving(false);
    }
  }

  async function removeScenario(id: string) {
    setScenarios((prev) => prev.filter((s) => s.id !== id));
    setSelectedForCompare((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setComparison(null);
    await deleteScenarioAction(projectId, id);
  }

  function toggleCompare(id: string) {
    setSelectedForCompare((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setComparison(null);
  }

  async function runComparison() {
    const ids = [...selectedForCompare];
    if (ids.length < 2) return;
    const scenarioTowerId = scenarios.find((s) => s.id === ids[0])?.towerId;
    if (!scenarioTowerId || !ids.every((id) => scenarios.find((s) => s.id === id)?.towerId === scenarioTowerId)) return;
    setComparing(true);
    try {
      setComparison(await compareScenariosAction(scenarioTowerId, ids, month));
    } finally {
      setComparing(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-8">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">What-If Simulation</h1>
        <p className="mt-1 text-sm text-slate-500">
          Computes a hypothetical schedule consequence using the project&apos;s real activity dependencies — it is a scenario, not a
          forecast, and nothing here is written back to the project data.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Tower</label>
          <select
            value={towerId}
            onChange={(e) => setTowerId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
          >
            {towers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Additional delay (days)</label>
          <input
            type="number"
            min={1}
            max={180}
            value={delayDays}
            onChange={(e) => setDelayDays(Number(e.target.value))}
            className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
          />
        </div>
        <button
          onClick={run}
          disabled={loading}
          className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-amber-400 disabled:opacity-50"
        >
          {loading ? "Simulating…" : "Run Simulation"}
        </button>
      </div>

      {result && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <SimulationBadge />
            <span className="text-xs text-slate-400">Injected at: {result.injectedActivity.name}</span>
          </div>

          <p className="rounded-lg bg-violet-50 px-4 py-3 text-sm text-violet-900">{result.narrative}</p>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Baseline</div>
              <div className="mt-1 text-lg font-semibold text-slate-800">{result.baseline.projectedCompletionDate}</div>
              <div className="text-xs text-slate-400">Day {result.baseline.projectedCompletionDay} from project start</div>
            </div>
            <div className="rounded-xl border border-violet-200 bg-violet-50 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-violet-500">Simulated</div>
              <div className="mt-1 text-lg font-semibold text-violet-900">{result.simulated.projectedCompletionDate}</div>
              <div className="text-xs text-violet-500">Day {result.simulated.projectedCompletionDay} from project start</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Estimated cost impact (simulation estimate)</div>
            <div className="mt-1 text-xl font-bold text-amber-600">{formatUsd(result.estimatedCostImpactCents)}</div>
            <div className="text-xs text-slate-400">Derived from the project&apos;s own overhead cost rate — not a fixed assumption.</div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Affected downstream activities ({result.affectedActivities.length})
            </h3>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Activity</th>
                    <th className="px-4 py-2">Baseline end (day)</th>
                    <th className="px-4 py-2">Simulated end (day)</th>
                    <th className="px-4 py-2">Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.affectedActivities.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2 text-slate-700">{a.name}</td>
                      <td className="px-4 py-2 text-slate-500">{a.baselineEndDay}</td>
                      <td className="px-4 py-2 text-slate-500">{a.simulatedEndDay}</td>
                      <td className="px-4 py-2 font-medium text-violet-600">+{a.deltaDays}d</td>
                    </tr>
                  ))}
                  {result.affectedActivities.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-4 text-center text-slate-400">
                        No downstream activities are affected by this delay.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <input
              type="text"
              placeholder={`${result.towerName} +${delayDays}d`}
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
            <button
              onClick={saveScenario}
              disabled={saving}
              className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save as Scenario"}
            </button>
          </div>
        </div>
      )}

      {scenarios.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Saved Scenarios ({scenarios.length})</h2>
            <button
              onClick={runComparison}
              disabled={selectedForCompare.size < 2 || comparing}
              className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40"
            >
              {comparing ? "Comparing…" : `Compare selected (${selectedForCompare.size})`}
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-8 px-4 py-2"></th>
                  <th className="px-4 py-2">Name</th>
                  <th className="px-4 py-2">Tower</th>
                  <th className="px-4 py-2">Extra delay</th>
                  <th className="px-4 py-2">Projected completion</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scenarios.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2">
                      <input type="checkbox" checked={selectedForCompare.has(s.id)} onChange={() => toggleCompare(s.id)} />
                    </td>
                    <td className="px-4 py-2 text-slate-700">{s.name}</td>
                    <td className="px-4 py-2 text-slate-500">{s.towerName}</td>
                    <td className="px-4 py-2 text-slate-500">+{s.extraDelayDays}d</td>
                    <td className="px-4 py-2 text-slate-500">{s.result.simulated.projectedCompletionDate}</td>
                    <td className="px-4 py-2 text-right">
                      <button onClick={() => removeScenario(s.id)} className="text-xs font-medium text-red-500 hover:text-red-700">
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {comparison && (
            <div className="rounded-xl border border-violet-200 bg-violet-50 p-4">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-violet-500">
                Compared against the tower&apos;s current real schedule (recomputed live, not a stale cached baseline)
              </div>
              <div className="mb-3 text-sm text-violet-900">Current baseline completion: {comparison.currentBaselineCompletionDate}</div>
              <div className="space-y-1.5">
                {comparison.scenarios.map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-sm">
                    <span className="text-slate-700">{s.name}</span>
                    <span className="text-slate-500">
                      {s.completionDate} <span className="font-medium text-violet-600">(+{s.deltaFromCurrentBaselineDays}d vs. current)</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
