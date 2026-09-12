import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { resolveMonth } from "@/lib/twin/resolve-month";
import { getFindings } from "@/lib/twin/findings";
import { TimelineBar } from "@/components/TimelineBar";
import { SeverityBadge, CategoryBadge } from "@/components/badges";

export const dynamic = "force-dynamic";

export default async function IntelligencePage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ month?: string }> }) {
  const { projectId } = await params;
  const { month: monthParam } = await searchParams;
  const project = await getProjectOrThrow(projectId);
  const month = resolveMonth(monthParam, project.currentMonth);
  const findings = await getFindings(projectId, month);

  const counts = {
    CRITICAL: findings.filter((f) => f.severity === "CRITICAL").length,
    HIGH: findings.filter((f) => f.severity === "HIGH").length,
    MEDIUM: findings.filter((f) => f.severity === "MEDIUM").length,
    LOW: findings.filter((f) => f.severity === "LOW").length,
  };

  return (
    <div className="flex flex-1 flex-col">
      <TimelineBar month={month} />
      <div className="mx-auto w-full max-w-5xl space-y-6 p-8">
        <header>
          <h1 className="text-2xl font-semibold text-slate-900">Project Intelligence</h1>
          <p className="mt-1 text-sm text-slate-500">
            Every finding below is computed directly from schedule, cost, material, and incident data — never invented. Expand
            &ldquo;Evidence&rdquo; to see the exact numbers behind each conclusion.
          </p>
        </header>

        <div className="grid grid-cols-4 gap-3">
          <CountCard label="Critical" count={counts.CRITICAL} color="text-red-600" />
          <CountCard label="High" count={counts.HIGH} color="text-orange-600" />
          <CountCard label="Medium" count={counts.MEDIUM} color="text-amber-600" />
          <CountCard label="Low" count={counts.LOW} color="text-slate-500" />
        </div>

        <div className="space-y-3">
          {findings.map((f) => (
            <div key={f.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={f.severity} />
                <CategoryBadge category={f.category} />
                {f.towerName && <span className="ml-auto text-xs text-slate-400">{f.towerName}</span>}
              </div>
              <h3 className="mt-2 text-sm font-semibold text-slate-900">{f.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{f.explanation}</p>
              <details className="mt-3 text-xs text-slate-400">
                <summary className="cursor-pointer select-none hover:text-slate-600">Evidence & source</summary>
                <p className="mt-1 text-slate-500">Source: {f.source}</p>
                <pre className="mt-1 max-w-full overflow-x-auto rounded bg-slate-50 p-2 text-[11px] text-slate-600">
                  {JSON.stringify(f.evidence, null, 2)}
                </pre>
              </details>
            </div>
          ))}
          {findings.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
              No findings at Month {month} — everything is tracking to plan.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function CountCard({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-center">
      <div className={`text-2xl font-bold ${color}`}>{count}</div>
      <div className="text-xs font-medium text-slate-400">{label}</div>
    </div>
  );
}
