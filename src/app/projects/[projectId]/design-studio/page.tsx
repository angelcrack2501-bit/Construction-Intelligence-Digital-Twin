import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { listDesignsAction } from "./actions";
import { renderPreview2D } from "@/lib/design-engine/preview-2d";
import { DesignStudioChat } from "./DesignStudioChat";

export const dynamic = "force-dynamic";

export default async function DesignStudioPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const project = await getProjectOrThrow(projectId);
  const designs = await listDesignsAction(project.id);

  return (
    <div className="flex flex-1 flex-col p-8">
      <header className="mx-auto mb-6 w-full max-w-5xl">
        <h1 className="text-2xl font-semibold text-slate-900">Design Studio</h1>
        <p className="mt-1 text-sm text-slate-500">
          Describe una idea en lenguaje natural, revísala por conversación, y apruébala como una especificación versionada — antes de
          convertirse en cualquier geometría 3D. Motor por reglas (no un LLM): reconoce apartamentos por número de habitaciones y
          dimensiones, y revisiones tipo &quot;haz la sala más grande&quot;.
        </p>
      </header>
      <DesignStudioChat projectId={project.id} existingDesigns={designs.map((d) => ({ ...d, previewSvg: renderPreview2D(d.spec) }))} />
    </div>
  );
}
