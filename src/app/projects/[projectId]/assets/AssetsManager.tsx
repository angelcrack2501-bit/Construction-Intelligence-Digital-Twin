"use client";

import { Suspense, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Bounds, useGLTF } from "@react-three/drei";
import { useLoader } from "@react-three/fiber";
import { OBJLoader, FBXLoader } from "three-stdlib";
import { uploadProjectAssetAction, deleteProjectAssetAction, setShowInTwinAction } from "./actions";
import { CATEGORY_LABEL, categoryForFilename, extensionOf, isPreviewable2DPlan, type AssetCategory } from "@/lib/twin/project-assets";

export interface ProjectAssetView {
  id: string;
  category: AssetCategory;
  title: string;
  sourceFilename: string;
  filePath: string;
  mimeType: string;
  fileSizeBytes: number;
  relatedTowerId: string | null;
  relatedTowerName: string | null;
  showInTwin: boolean;
  uploadedAt: string;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function GltfModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  return <primitive object={scene} />;
}
function ObjModel({ url }: { url: string }) {
  const obj = useLoader(OBJLoader, url);
  return <primitive object={obj} />;
}
function FbxModel({ url }: { url: string }) {
  const obj = useLoader(FBXLoader, url);
  return <primitive object={obj} />;
}

/** A live, real 3D preview of the uploaded file — not a static thumbnail — so an architect's actual export renders here exactly as it will in the Digital Twin overlay. Auto-frames via drei's Bounds since an arbitrary import can be any scale/origin. */
function Model3DPreview({ url, extension }: { url: string; extension: string }) {
  return (
    <div className="h-56 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      <Canvas camera={{ position: [3, 3, 3], fov: 40 }}>
        <ambientLight intensity={0.8} />
        <directionalLight position={[5, 8, 5]} intensity={0.9} />
        <directionalLight position={[-5, 3, -5]} intensity={0.3} />
        <Suspense fallback={null}>
          <Bounds fit clip observe margin={1.3}>
            {extension === "obj" ? <ObjModel url={url} /> : extension === "fbx" ? <FbxModel url={url} /> : <GltfModel url={url} />}
          </Bounds>
        </Suspense>
        <OrbitControls makeDefault />
      </Canvas>
    </div>
  );
}

function UploadForm({ projectId, towers }: { projectId: string; towers: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pickedName, setPickedName] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const pickedCategory = pickedName ? categoryForFilename(pickedName) : null;
  const towerRelevant = pickedCategory === "MODEL_3D" || pickedCategory === "PLAN_2D";

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await uploadProjectAssetAction(projectId, fd);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      formRef.current?.reset();
      setPickedName(null);
      router.refresh();
    });
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <label className="block text-xs font-medium text-slate-500">Archivo</label>
        <input
          type="file"
          name="file"
          required
          onChange={(e) => setPickedName(e.target.files?.[0]?.name ?? null)}
          className="mt-1 block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-200"
        />
        <p className="mt-1 text-[11px] text-slate-400">
          Modelo 3D: .glb .gltf .obj .fbx · Imagen: .jpg .png .webp .gif · Video: .mp4 .mov .webm · Plano: .pdf .dwg .dxf
        </p>
        {pickedCategory && <p className="mt-1 text-[11px] font-medium text-amber-600">Detectado como: {CATEGORY_LABEL[pickedCategory]}</p>}
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-500">Título (opcional)</label>
        <input name="title" type="text" placeholder="p. ej. Fachada Torre 2 — versión aprobada" className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-sm" />
      </div>
      {towerRelevant && (
        <div>
          <label className="block text-xs font-medium text-slate-500">Torre relacionada (opcional)</label>
          <select name="relatedTowerId" className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-sm">
            <option value="">— Ninguna / General del proyecto —</option>
            {towers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-slate-900 transition-colors hover:bg-amber-400 disabled:opacity-50"
      >
        {pending ? "Subiendo…" : "Subir archivo"}
      </button>
    </form>
  );
}

function AssetCard({ projectId, asset }: { projectId: string; asset: ProjectAssetView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const ext = extensionOf(asset.sourceFilename);

  function handleDelete() {
    if (!confirm(`¿Eliminar "${asset.title}"? Esta acción no se puede deshacer.`)) return;
    startTransition(async () => {
      await deleteProjectAssetAction(projectId, asset.id);
      router.refresh();
    });
  }

  function handleToggleTwin(checked: boolean) {
    startTransition(async () => {
      await setShowInTwinAction(projectId, asset.id, checked);
      router.refresh();
    });
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-slate-800" title={asset.title}>
            {asset.title}
          </div>
          <div className="text-[11px] text-slate-400">
            {CATEGORY_LABEL[asset.category]} · {formatBytes(asset.fileSizeBytes)} · {new Date(asset.uploadedAt).toLocaleString()}
            {asset.relatedTowerName && ` · ${asset.relatedTowerName}`}
          </div>
        </div>
        <button onClick={handleDelete} disabled={pending} className="shrink-0 text-xs font-medium text-red-500 hover:underline disabled:opacity-50">
          Eliminar
        </button>
      </div>

      {asset.category === "MODEL_3D" && ["glb", "gltf", "obj", "fbx"].includes(ext) && (
        <>
          <Model3DPreview url={asset.filePath} extension={ext} />
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={asset.showInTwin} onChange={(e) => handleToggleTwin(e.target.checked)} disabled={pending} className="h-3.5 w-3.5" />
            Mostrar en el Digital Twin 3D (aparece junto a las cajas de avance de {asset.relatedTowerName ?? "la torre asociada"} como diseño real de referencia)
          </label>
          {!asset.relatedTowerId && <p className="text-[11px] text-amber-600">Sin torre asignada — edítalo (elimina y vuelve a subir) para ligarlo a una torre y poder mostrarlo en el Twin.</p>}
        </>
      )}

      {asset.category === "IMAGE" && (
        // eslint-disable-next-line @next/next/no-img-element -- local/uploaded file, not an optimizable remote asset
        <img src={asset.filePath} alt={asset.title} className="max-h-64 w-full rounded-lg border border-slate-100 object-contain" />
      )}

      {asset.category === "VIDEO" && <video src={asset.filePath} controls className="w-full rounded-lg border border-slate-100" />}

      {asset.category === "PLAN_2D" &&
        (isPreviewable2DPlan(asset.sourceFilename) ? (
          <iframe src={asset.filePath} className="h-72 w-full rounded-lg border border-slate-100" title={asset.title} />
        ) : (
          <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-500">
            Formato .{ext.toUpperCase()} — no se puede previsualizar en el navegador, pero queda archivado.{" "}
            <a href={asset.filePath} download className="font-medium text-amber-600 hover:underline">
              Descargar
            </a>
          </p>
        ))}

      {asset.category === "OTHER" && (
        <a href={asset.filePath} download className="text-xs font-medium text-amber-600 hover:underline">
          Descargar {asset.sourceFilename}
        </a>
      )}
    </div>
  );
}

export function AssetsManager({ projectId, towers, assets }: { projectId: string; towers: { id: string; name: string }[]; assets: ProjectAssetView[] }) {
  const groups: { category: AssetCategory; items: ProjectAssetView[] }[] = (["MODEL_3D", "IMAGE", "VIDEO", "PLAN_2D", "OTHER"] as AssetCategory[])
    .map((category) => ({ category, items: assets.filter((a) => a.category === category) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      <UploadForm projectId={projectId} towers={towers} />

      {groups.length === 0 && <p className="text-sm text-slate-400">Aún no se ha subido ningún archivo.</p>}

      {groups.map((g) => (
        <section key={g.category}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            {CATEGORY_LABEL[g.category]} ({g.items.length})
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {g.items.map((a) => (
              <AssetCard key={a.id} projectId={projectId} asset={a} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
