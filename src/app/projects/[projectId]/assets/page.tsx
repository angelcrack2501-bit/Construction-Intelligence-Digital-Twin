import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { prisma } from "@/lib/prisma";
import { AssetsManager } from "./AssetsManager";

export const dynamic = "force-dynamic";

export default async function ProjectAssetsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const project = await getProjectOrThrow(projectId);
  const [towers, assets] = await Promise.all([
    prisma.tower.findMany({ where: { projectId: project.id }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    prisma.projectAsset.findMany({ where: { projectId: project.id }, orderBy: { uploadedAt: "desc" }, include: { relatedTower: { select: { name: true } } } }),
  ]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-8">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Diseños y Levantamientos Reales</h1>
        <p className="mt-1 text-sm text-slate-500">
          Sube el diseño real de tu arquitecta (modelo 3D, renders, planos) o el material de un vuelo de dron (fotos, video, o una
          malla ya procesada por fotogrametría) y quedan archivados aquí, ligados al proyecto. Un modelo 3D (GLB/OBJ/FBX) puede
          además activarse para que aparezca junto a las torres en el Digital Twin 3D, como referencia del diseño real sin afectar
          el seguimiento de avance — ver el interruptor &quot;Mostrar en el Twin&quot; en cada uno.
        </p>
      </header>

      <AssetsManager
        projectId={projectId}
        towers={towers}
        assets={assets.map((a) => ({
          id: a.id,
          category: a.category as "MODEL_3D" | "IMAGE" | "VIDEO" | "PLAN_2D" | "OTHER",
          title: a.title,
          sourceFilename: a.sourceFilename,
          filePath: a.filePath,
          mimeType: a.mimeType,
          fileSizeBytes: a.fileSizeBytes,
          relatedTowerId: a.relatedTowerId,
          relatedTowerName: a.relatedTower?.name ?? null,
          showInTwin: a.showInTwin,
          uploadedAt: a.uploadedAt.toISOString(),
        }))}
      />
    </div>
  );
}
