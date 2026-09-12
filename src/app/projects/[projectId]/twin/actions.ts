"use server";

import { saveFinishSelection, type FinishSelection } from "@/lib/twin/finish-selection";

/** Cosmetic only — never touches CostLine or ActivitySnapshot rows. */
export async function saveFinishSelectionAction(elementId: string, selection: FinishSelection) {
  await saveFinishSelection(elementId, selection);
}
