import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { prisma } from "@/lib/prisma";
import { formatUsd } from "@/lib/twin/format";
import { archiveProjectAction } from "../../actions";
import { UpdateBudgetForm } from "./UpdateBudgetForm";

export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = {
  PROJECT_CREATED: "Project created",
  BUDGET_UPDATED: "Budget updated",
  PROJECT_ARCHIVED: "Project archived",
  PROJECT_RESTORED: "Project restored",
};

export default async function SettingsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const project = await getProjectOrThrow(projectId);
  const auditLog = await prisma.auditLog.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } });

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 p-8">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Settings & Audit — {project.name}</h1>
        <p className="mt-1 text-sm text-slate-500">Project-level settings and the full history of key events for this project.</p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Budget</h2>
        <p className="mt-1 text-2xl font-bold text-slate-900">{formatUsd(Number(project.budgetPlannedCents))}</p>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <UpdateBudgetForm projectId={projectId} currentBudgetDollars={Number(project.budgetPlannedCents) / 100} />
        </div>
      </section>

      <section className="rounded-xl border border-red-200 bg-red-50 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-red-500">Danger Zone</h2>
        <p className="mt-1 text-sm text-red-700">
          Archiving hides this project from the active list but keeps all its data — towers, schedule, documents, and this audit log
          — intact. It can be restored later from the Project Hub.
        </p>
        <form
          action={async () => {
            "use server";
            await archiveProjectAction(projectId);
          }}
          className="mt-3"
        >
          <button className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100">
            Archive This Project
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Audit Log ({auditLog.length})</h2>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100">
            {auditLog.map((entry) => (
              <li key={entry.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-slate-800">{ACTION_LABEL[entry.action] ?? entry.action}</span>
                  <time className="shrink-0 text-xs text-slate-400">{new Date(entry.createdAt).toLocaleString()}</time>
                </div>
                <p className="mt-1 text-xs text-slate-500">{entry.summary}</p>
              </li>
            ))}
            {auditLog.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-400">No audit events yet.</li>}
          </ul>
        </div>
      </section>
    </div>
  );
}
