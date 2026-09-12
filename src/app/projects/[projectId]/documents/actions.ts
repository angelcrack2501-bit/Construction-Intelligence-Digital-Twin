"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { extractDocument, extractTowerNumber } from "@/lib/twin/document-extractor";
import type { ExtractionResult } from "@/lib/twin/document-extractor";

export interface ProcessedDocument extends ExtractionResult {
  matchedTowerId: string | null;
  matchedTowerName: string | null;
}

/** Runs the real (deterministic, local) extraction pipeline — no persistence yet. */
export async function processDocumentAction(projectId: string, rawText: string): Promise<ProcessedDocument> {
  const result = extractDocument(rawText);
  const towerNumber = extractTowerNumber(result.fields.torre);
  let matchedTowerId: string | null = null;
  let matchedTowerName: string | null = null;
  if (towerNumber) {
    const tower = await prisma.tower.findFirst({ where: { projectId, name: { contains: `Tower ${towerNumber}` } } });
    if (tower) {
      matchedTowerId = tower.id;
      matchedTowerName = tower.name;
    }
  }
  return { ...result, matchedTowerId, matchedTowerName };
}

/** Human-in-the-loop: persists the document only once the user confirms the extracted fields. */
export async function validateDocumentAction(
  projectId: string,
  input: {
    title: string;
    filename: string;
    rawText: string;
    documentType: string;
    fieldsJson: string;
    towerId: string | null;
  },
) {
  await prisma.document.create({
    data: {
      projectId,
      type: input.documentType,
      title: input.title,
      sourceFilename: input.filename,
      rawText: input.rawText,
      extractedJson: input.fieldsJson,
      status: "VALIDATED",
      relatedTowerId: input.towerId,
    },
  });
  revalidatePath(`/projects/${projectId}/documents`);
}
