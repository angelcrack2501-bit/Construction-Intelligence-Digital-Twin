import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { prisma } from "@/lib/prisma";
import { DocumentUploader } from "./DocumentUploader";

export const dynamic = "force-dynamic";

export default async function DocumentsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const project = await getProjectOrThrow(projectId);
  const documents = await prisma.document.findMany({
    where: { projectId: project.id },
    include: { relatedTower: true },
    orderBy: { uploadedAt: "desc" },
  });

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-8">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Document Intelligence</h1>
        <p className="mt-1 text-sm text-slate-500">
          Upload → extraction → classification → structuring → validation → association with the project. A local, deterministic
          parser (no external OCR/ML service) — see the note on the upload panel.
        </p>
      </header>

      <DocumentUploader projectId={projectId} />

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Project Documents ({documents.length})</h2>
        <div className="space-y-2">
          {documents.map((d) => {
            const fields = d.extractedJson ? (JSON.parse(d.extractedJson) as Record<string, string | null>) : null;
            return (
              <details key={d.id} className="rounded-lg border border-slate-200 bg-white p-3">
                <summary className="flex cursor-pointer items-center justify-between text-sm">
                  <span className="font-medium text-slate-800">{d.title}</span>
                  <span className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">{d.type}</span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700">{d.status}</span>
                    {d.relatedTower && <span>{d.relatedTower.name}</span>}
                  </span>
                </summary>
                {fields && (
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs">
                    {Object.entries(fields).map(([k, v]) => (
                      <div key={k}>
                        <span className="font-medium uppercase tracking-wide text-slate-400">{k}: </span>
                        <span className="text-slate-600">{v ?? "—"}</span>
                      </div>
                    ))}
                  </div>
                )}
              </details>
            );
          })}
        </div>
      </section>
    </div>
  );
}
