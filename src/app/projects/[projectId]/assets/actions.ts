"use server";

import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { categoryForFilename } from "@/lib/twin/project-assets";

export interface UploadAssetError {
  error: string;
}

const MAX_FILE_SIZE_BYTES = 200 * 1024 * 1024; // 200 MB — generous for a drone video, still bounded.

/** Strips any directory components and anything that isn't a safe filename character — the only defense a server-side file write needs against a crafted filename ("../../etc/passwd", null bytes, etc). */
function safeBasename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.length > 0 ? base : "archivo";
}

/**
 * Real-world project asset upload — the architect's own exterior design
 * (GLB/OBJ/FBX), reference renders/photos, drone video, or 2D plans. Files
 * land on local disk under public/uploads/<projectId>/ (same pattern as
 * design-studio's Blender output under public/generated/designs/) and are
 * tracked in the ProjectAsset table so they survive a server restart and
 * can be listed/previewed/toggled into the Digital Twin.
 */
export async function uploadProjectAssetAction(projectId: string, formData: FormData): Promise<{ id: string } | UploadAssetError> {
  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "No se recibió ningún archivo." };
  if (file.size === 0) return { error: "El archivo está vacío." };
  if (file.size > MAX_FILE_SIZE_BYTES) return { error: `El archivo supera el límite de ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB.` };

  const title = (formData.get("title") as string | null)?.trim() || file.name;
  const relatedTowerId = (formData.get("relatedTowerId") as string | null) || null;
  const category = categoryForFilename(file.name);

  const dir = path.join(process.cwd(), "public", "uploads", projectId);
  await fs.mkdir(dir, { recursive: true });
  const storedName = `${randomUUID()}-${safeBasename(file.name)}`;
  const diskPath = path.join(dir, storedName);
  const bytes = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(diskPath, bytes);

  const asset = await prisma.projectAsset.create({
    data: {
      projectId,
      category,
      title,
      sourceFilename: file.name,
      filePath: `/uploads/${projectId}/${storedName}`,
      mimeType: file.type || "application/octet-stream",
      fileSizeBytes: file.size,
      relatedTowerId: category === "MODEL_3D" || category === "PLAN_2D" ? relatedTowerId : null,
    },
  });

  revalidatePath(`/projects/${projectId}/assets`);
  revalidatePath(`/projects/${projectId}/twin`);
  return { id: asset.id };
}

export async function deleteProjectAssetAction(projectId: string, assetId: string): Promise<void> {
  const asset = await prisma.projectAsset.findUnique({ where: { id: assetId } });
  if (!asset || asset.projectId !== projectId) return;
  await prisma.projectAsset.delete({ where: { id: assetId } });
  const diskPath = path.join(process.cwd(), "public", asset.filePath.replace(/^\//, ""));
  await fs.rm(diskPath, { force: true });
  revalidatePath(`/projects/${projectId}/assets`);
  revalidatePath(`/projects/${projectId}/twin`);
}

/** MODEL_3D-only: whether the Digital Twin 3D view should overlay this real design in place of the abstract progress boxes for its tower. */
export async function setShowInTwinAction(projectId: string, assetId: string, showInTwin: boolean): Promise<void> {
  const asset = await prisma.projectAsset.findUnique({ where: { id: assetId } });
  if (!asset || asset.projectId !== projectId || asset.category !== "MODEL_3D") return;
  await prisma.projectAsset.update({ where: { id: assetId }, data: { showInTwin } });
  revalidatePath(`/projects/${projectId}/assets`);
  revalidatePath(`/projects/${projectId}/twin`);
}
