/**
 * Design comparison (Fase 11 — integrating the Scenario Engine with Design
 * Versioning). "Design A vs Design B" is a real structural diff of two
 * `DesignSpecification`s, not just two SVGs shown side by side: which
 * components were added, removed, or changed dimensions/material — the
 * data a Scenario would actually want to reason about ("this alternative
 * makes the kitchen 20% bigger"), not just a visual difference.
 */
import type { DesignComponent, DesignSpecification } from "./types";

export interface ComponentChange {
  componentId: string;
  label: string;
  dimensionsBefore?: DesignComponent["dimensions"];
  dimensionsAfter?: DesignComponent["dimensions"];
  materialRefBefore?: string;
  materialRefAfter?: string;
}

export interface DesignDiff {
  added: DesignComponent[];
  removed: DesignComponent[];
  changed: ComponentChange[];
  /** Total footprint area (width*length) before/after, when both specs declare dimensions — the single most useful number for "is this alternative bigger or smaller." */
  totalAreaBefore: number | null;
  totalAreaAfter: number | null;
}

function dimensionsEqual(a?: DesignComponent["dimensions"], b?: DesignComponent["dimensions"]): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.width === b.width && a.length === b.length && a.height === b.height && a.unit === b.unit;
}

function totalArea(spec: DesignSpecification): number | null {
  return spec.dimensions ? spec.dimensions.width * spec.dimensions.length : null;
}

/** Pure structural diff between two specs — deliberately compares by component `id`, not array position, so reordering components never shows up as a spurious change. */
export function compareDesignSpecs(before: DesignSpecification, after: DesignSpecification): DesignDiff {
  const beforeById = new Map(before.components.map((c) => [c.id, c]));
  const afterById = new Map(after.components.map((c) => [c.id, c]));

  const added = after.components.filter((c) => !beforeById.has(c.id));
  const removed = before.components.filter((c) => !afterById.has(c.id));
  const changed: ComponentChange[] = [];

  for (const [id, beforeComponent] of beforeById) {
    const afterComponent = afterById.get(id);
    if (!afterComponent) continue;
    const dimsChanged = !dimensionsEqual(beforeComponent.dimensions, afterComponent.dimensions);
    const materialChanged = beforeComponent.materialRef !== afterComponent.materialRef;
    if (dimsChanged || materialChanged) {
      changed.push({
        componentId: id,
        label: afterComponent.label,
        dimensionsBefore: beforeComponent.dimensions,
        dimensionsAfter: afterComponent.dimensions,
        materialRefBefore: beforeComponent.materialRef,
        materialRefAfter: afterComponent.materialRef,
      });
    }
  }

  return { added, removed, changed, totalAreaBefore: totalArea(before), totalAreaAfter: totalArea(after) };
}
