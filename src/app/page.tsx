import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatUsd } from "@/lib/twin/format";
import { archiveProjectAction, restoreProjectAction } from "./projects/actions";

export const dynamic = "force-dynamic";

export default async function ProjectHubPage() {
  const [active, archived] = await Promise.all([
    prisma.project.findMany({ where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, include: { towers: true } }),
    prisma.project.findMany({ where: { status: "ARCHIVED" }, orderBy: { archivedAt: "desc" }, include: { towers: true } }),
  ]);

  return (
    <div className="min-h-screen bg-[#f4f5f7]">
      <div className="mx-auto max-w-5xl space-y-8 p-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-amber-500 text-sm font-bold text-slate-900">CI</div>
              <div>
                <h1 className="text-lg font-semibold text-slate-900">Construction Intelligence</h1>
                <p className="text-xs text-slate-500">Digital Twin PoC — Project Hub</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/world-studio" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500">
              AI World Engine →
            </Link>
            <Link href="/projects/new" className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-amber-400">
              + New Project
            </Link>
          </div>
        </header>

        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Active Projects ({active.length})</h2>
          {active.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-400">
              No active projects. Create one to get started.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {active.map((p) => (
                <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-md">
                  <Link href={`/projects/${p.id}/overview`} className="block">
                    <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{p.code} · {p.city}</div>
                    <h3 className="mt-1 text-base font-semibold text-slate-900">{p.name}</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {p.towers.length} tower{p.towers.length === 1 ? "" : "s"} · {formatUsd(Number(p.budgetPlannedCents))} budget
                    </p>
                  </Link>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <Link href={`/projects/${p.id}/overview`} className="text-xs font-medium text-amber-600 hover:underline">
                      Open Digital Twin →
                    </Link>
                    <form
                      action={async () => {
                        "use server";
                        await archiveProjectAction(p.id);
                      }}
                    >
                      <button className="text-xs font-medium text-slate-400 hover:text-red-600">Archive</button>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {archived.length > 0 && (
          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Archived ({archived.length})</h2>
            <div className="space-y-2">
              {archived.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
                  <div>
                    <span className="text-sm font-medium text-slate-600">{p.name}</span>
                    <span className="ml-2 text-xs text-slate-400">
                      archived {p.archivedAt ? new Date(p.archivedAt).toLocaleDateString() : ""}
                    </span>
                  </div>
                  <form
                    action={async () => {
                      "use server";
                      await restoreProjectAction(p.id);
                    }}
                  >
                    <button className="text-xs font-medium text-amber-600 hover:underline">Restore</button>
                  </form>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
