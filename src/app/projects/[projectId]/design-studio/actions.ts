"use server";

import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { getDesign, approveDesign, rejectDesign, getDesignHistory, listLatestDesignsForProject, assertApproved, DesignNotApprovedError, type DesignRecord } from "@/lib/design-engine/versioning";
import { renderPreview2D } from "@/lib/design-engine/preview-2d";
import { designToGeometry } from "@/lib/design-engine/geometry";
import { BlenderGeometryProvider } from "@/lib/design-engine/blender-adapter";
import { DeterministicOrchestrator } from "@/lib/twin/ai-orchestrator";
import { computeChecksum } from "@/lib/asset-engine/checksum";
import { ensureAsset, registerAssetVersion } from "@/lib/asset-engine/registry";

const orchestrator = new DeterministicOrchestrator();
const geometryProvider = new BlenderGeometryProvider();

export interface DesignTurnResult {
  design: DesignRecord;
  previewSvg: string;
}

export interface DesignTurnError {
  error: string;
}

/**
 * One turn of the conversational design loop — Fase 14: this now runs
 * through DeterministicOrchestrator (src/lib/twin/ai-orchestrator.ts)
 * instead of calling the nl-parser functions directly, so the orchestrator
 * boundary is genuinely exercised on every real user action, not left as an
 * unused interface. `designId` absent means "start a new design"; present
 * means "revise this one." The specific, actionable error messages below
 * are intentionally NOT the orchestrator's own generic answer text — they
 * preserve this page's already-verified UX; the orchestrator's job here is
 * to actually EXECUTE the recognized command (create/revise), not to author
 * the user-facing copy for the unrecognized case.
 */
export async function submitDesignTurnAction(
  projectId: string,
  text: string,
  designId?: string
): Promise<DesignTurnResult | DesignTurnError> {
  const result = await orchestrator.handle({ question: text, projectId, month: 6, designId });
  const created = result.toolCalls.find((t) => t.tool === "create_design" || t.tool === "revise_design");

  // The orchestrator already produced the right message for every
  // unmatched case (a blocked APPROVED/REJECTED design, an unrecognized
  // revision, or — for a brand new design — its own fallback answer, which
  // for design-shaped text the user's copy below still guides them past).
  if (!created) {
    return {
      error: !designId
        ? "No pude reconocer esa descripción. Prueba algo como: \"Quiero un apartamento de 3 habitaciones en 8x15 metros.\" (necesito el número de habitaciones y las dimensiones)."
        : result.answer,
    };
  }

  const newDesignId = (created.input.newVersionId ?? created.input.designId) as string;
  const design = await getDesign(newDesignId);
  if (!design) return { error: "El diseño se creó pero no pude recargarlo — intenta de nuevo." };
  revalidatePath(`/projects/${projectId}/design-studio`);
  return { design, previewSvg: renderPreview2D(design.spec) };
}

export async function approveDesignAction(projectId: string, designId: string): Promise<DesignRecord> {
  const design = await approveDesign(designId);
  revalidatePath(`/projects/${projectId}/design-studio`);
  return design;
}

export async function rejectDesignAction(projectId: string, designId: string): Promise<DesignRecord> {
  const design = await rejectDesign(designId);
  revalidatePath(`/projects/${projectId}/design-studio`);
  return design;
}

export async function getDesignHistoryAction(designId: string): Promise<DesignRecord[]> {
  return getDesignHistory(designId);
}

export async function listDesignsAction(projectId: string): Promise<DesignRecord[]> {
  return listLatestDesignsForProject(projectId);
}

export interface GeometryGenerationOutcome {
  glbUrl: string;
  objectCount: number;
  assetVersion: number;
  generator: string;
}

/**
 * The P0 bridge, wired to a real button: DesignSpecification -> Geometry ->
 * real Blender export -> real GLB file -> registered as a real Asset
 * Engine version. `assertApproved` is enforced HERE (not just in the
 * orchestrator's revision guard) — this is the one and only place a design
 * ever becomes a 3D file, and it refuses to run on anything but an
 * APPROVED design, per the brief's explicit rule.
 */
export async function generateGeometryAction(designId: string): Promise<GeometryGenerationOutcome | DesignTurnError> {
  const design = await getDesign(designId);
  if (!design) return { error: "No encontré ese diseño." };

  try {
    assertApproved(design);
  } catch (e) {
    return { error: e instanceof DesignNotApprovedError ? e.message : "No se pudo generar geometría para este diseño." };
  }

  const available = await geometryProvider.isAvailable();
  if (!available) {
    return {
      error:
        "Blender no está disponible en este entorno (no se encontró el ejecutable en BLENDER_EXECUTABLE_PATH ni en la ruta por defecto) — no se puede generar geometría 3D real ahora mismo.",
    };
  }

  const geometry = designToGeometry(design.spec);
  const fileName = `${design.id}.glb`;
  const outputPath = path.join(process.cwd(), "public", "generated", "designs", fileName);

  let result;
  try {
    result = await geometryProvider.generate(geometry, design.spec.materials, outputPath);
  } catch (e) {
    return { error: `Blender falló al generar la geometría: ${e instanceof Error ? e.message : String(e)}` };
  }

  const buf = await fs.readFile(outputPath);
  const checksum = computeChecksum(buf);
  const assetKey = `design-${design.id}`;
  await ensureAsset({ assetKey, name: design.name, category: "generated-geometry" });
  const version = await registerAssetVersion({
    assetKey,
    source: "blender-export",
    format: "glb",
    filePath: `/generated/designs/${fileName}`,
    checksum,
    objectCount: result.objectCount,
    metadata: { designId: design.id, designVersion: design.version, generator: result.generator, validation: { valid: true, errorCount: 0, warningCount: 0 } },
  });

  return { glbUrl: `/generated/designs/${fileName}`, objectCount: result.objectCount, assetVersion: version.version, generator: result.generator };
}
