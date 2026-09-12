"use client";

import { useState } from "react";
import { runSimulationAction } from "./actions";
import type { SimulationResult } from "@/lib/twin/simulation";
import { SimulationBadge } from "@/components/badges";
import { formatUsd } from "@/lib/twin/format";

interface TowerOption {
  id: string;
  name: string;
}

export function SimulationForm({ towers, month }: { towers: TowerOption[]; month: number }) {
  const [towerId, setTowerId] = useState(towers[0]?.id ?? "");
  const [delayDays, setDelayDays] = useState(15);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [loading, setLoading] = useState(false);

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
        </div>
      )}
    </div>
  );
}
