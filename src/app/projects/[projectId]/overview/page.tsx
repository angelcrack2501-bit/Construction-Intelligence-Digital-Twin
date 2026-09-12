import Link from "next/link";
import { getProjectSnapshot } from "@/lib/twin/queries";
import { getFindings } from "@/lib/twin/findings";
import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { resolveMonth } from "@/lib/twin/resolve-month";
import { TimelineBar } from "@/components/TimelineBar";
import { formatUsd } from "@/lib/twin/format";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function OverviewPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ month?: string }> }) {
  const { projectId } = await params;
  const { month: monthParam } = await searchParams;
  const project = await getProjectOrThrow(projectId);
  const month = resolveMonth(monthParam, project.currentMonth);

  const snapshot = await getProjectSnapshot(projectId, month);
  const findings = await getFindings(projectId, month);
  const materials = await prisma.material.findMany({ where: { projectId }, include: { snapshots: { where: { month } }, supplier: true } });
  const incidents = await prisma.incident.findMany({ where: { projectId: project.id, month: { lte: month } }, orderBy: { month: "desc" }, take: 5, include: { tower: true } });

  const budgetExecutionPct = snapshot.overall.budgetPlannedCents > 0 ? (snapshot.overall.budgetActualCents / snapshot.overall.budgetPlannedCents) * 100 : 0;
  const criticalMaterials = materials.filter((m) => m.snapshots[0]?.status === "CRITICAL" || m.snapshots[0]?.status === "LOW");
  const highSeverityFindings = findings.filter((f) => f.severity === "HIGH" || f.severity === "CRITICAL");

  return (
    <div className="flex flex-1 flex-col">
      <TimelineBar month={month} />
      <div className="mx-auto w-full max-w-7xl space-y-8 p-8">
        <header>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
            {snapshot.project.code} · {snapshot.project.city} · 100% fictitious demo data
          </div>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">{snapshot.project.name}</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">{snapshot.project.description}</p>
        </header>

        {/* KPI row */}
        <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <Kpi label="Overall Progress" value={`${snapshot.overall.actualProgressPct.toFixed(1)}%`} sub={`Planned: ${snapshot.overall.plannedProgressPct.toFixed(1)}%`} tone={snapshot.overall.actualProgressPct < snapshot.overall.plannedProgressPct - 3 ? "warn" : "ok"} />
          <Kpi label="Budget Spent" value={formatUsd(snapshot.overall.budgetActualCents)} sub={`Planned: ${formatUsd(snapshot.overall.budgetPlannedCents)}`} tone={budgetExecutionPct > 105 ? "warn" : "ok"} />
          <Kpi label="Budget Execution" value={`${budgetExecutionPct.toFixed(1)}%`} sub="Actual / Planned" tone={budgetExecutionPct > 105 ? "warn" : "ok"} />
          <Kpi label="High-Severity Findings" value={String(highSeverityFindings.length)} sub="See Project Intelligence" tone={highSeverityFindings.length > 0 ? "warn" : "ok"} />
          <Kpi label="Critical Materials" value={String(criticalMaterials.length)} sub="Stock at risk" tone={criticalMaterials.length > 0 ? "warn" : "ok"} />
        </section>

        {/* Towers */}
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Progress by Tower</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {snapshot.towers.map((t) => {
              const gap = t.plannedProgressPct - t.actualProgressPct;
              const deviated = gap >= 3;
              return (
                <Link
                  key={t.id}
                  href={`/projects/${projectId}/twin?month=${month}&tower=${t.id}`}
                  className={`rounded-xl border bg-white p-4 transition-shadow hover:shadow-md ${deviated ? "border-red-200" : "border-slate-200"}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-800">{t.name}</span>
                    {deviated && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">-{gap.toFixed(1)}pt</span>}
                  </div>
                  <div className="mt-3 space-y-1">
                    <div className="flex justify-between text-xs text-slate-500">
                      <span>Actual {t.actualProgressPct.toFixed(1)}%</span>
                      <span>Planned {t.plannedProgressPct.toFixed(1)}%</span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="absolute h-full rounded-full bg-slate-300" style={{ width: `${t.plannedProgressPct}%` }} />
                      <div className={`absolute h-full rounded-full ${deviated ? "bg-red-500" : "bg-emerald-500"}`} style={{ width: `${t.actualProgressPct}%` }} />
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                    <span>{formatUsd(t.budgetActualCents)} spent</span>
                    {t.openIncidentCount > 0 && <span className="font-medium text-red-600">{t.openIncidentCount} open issue{t.openIncidentCount > 1 ? "s" : ""}</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Materials */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Materials</h2>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Material</th>
                    <th className="px-4 py-2">Stock</th>
                    <th className="px-4 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {materials.map((m) => {
                    const snap = m.snapshots[0];
                    const style =
                      snap?.status === "CRITICAL" ? "bg-red-100 text-red-800" : snap?.status === "LOW" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700";
                    return (
                      <tr key={m.id}>
                        <td className="px-4 py-2 text-slate-700">{m.name}</td>
                        <td className="px-4 py-2 text-slate-600">
                          {snap?.stockQty ?? "—"} {m.unit}
                        </td>
                        <td className="px-4 py-2">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${style}`}>{snap?.status ?? "N/A"}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Incidents */}
          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Recent Incidents</h2>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <ul className="divide-y divide-slate-100">
                {incidents.map((i) => (
                  <li key={i.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-slate-800">{i.title}</span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                          i.severity === "HIGH" || i.severity === "CRITICAL" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {i.severity}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      Month {i.month} · {i.tower?.name ?? "Project-wide"} · {i.status}
                    </div>
                  </li>
                ))}
                {incidents.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-400">No incidents recorded through this month.</li>}
              </ul>
            </div>
          </section>
        </div>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Top Deviations & Findings</h2>
            <Link href={`/projects/${projectId}/intelligence?month=${month}`} className="text-xs font-medium text-amber-600 hover:underline">
              View all findings →
            </Link>
          </div>
          <div className="space-y-2">
            {findings.slice(0, 4).map((f) => (
              <div key={f.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
                <div>
                  <span className="text-sm font-medium text-slate-800">{f.title}</span>
                  <p className="text-xs text-slate-500">{f.explanation}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                    f.severity === "HIGH" || f.severity === "CRITICAL" ? "bg-red-100 text-red-700" : f.severity === "MEDIUM" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {f.severity}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: "ok" | "warn" }) {
  return (
    <div className={`rounded-xl border bg-white p-4 ${tone === "warn" ? "border-amber-200" : "border-slate-200"}`}>
      <div className="text-xs font-medium text-slate-400">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${tone === "warn" ? "text-amber-600" : "text-slate-900"}`}>{value}</div>
      <div className="mt-1 text-xs text-slate-400">{sub}</div>
    </div>
  );
}
