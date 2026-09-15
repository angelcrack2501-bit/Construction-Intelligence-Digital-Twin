/**
 * Domain Plugins — Fase 16. The core (design-engine, asset-engine,
 * scene-graph) is domain-agnostic; this is the registry that lets a
 * specific vertical (construction, creative, ...) plug its own natural-
 * language parser and component vocabulary into that core WITHOUT the core
 * importing anything vertical-specific. Only two plugins are registered
 * (construction, creative), exactly as scoped — a robotics/industrial/
 * education/medical plugin is a real gap (`getPlugin` returns null for an
 * unregistered domain), not a stub pretending to exist.
 */
import type { DesignSpecification } from "../design-engine/types";
import type { RevisionResult } from "../design-engine/nl-parser";

export interface DomainPlugin {
  id: string;
  /** Which DesignSpecification.domain values this plugin handles. */
  domains: string[];
  /** Human label for a component `type` string — e.g. "room" -> "Habitación" for construction; falls back to the raw type when a plugin has nothing more specific. */
  describeComponentType(type: string): string;
  /** Whether this plugin can turn free text into a NEW DesignSpecification (creation) — false is an honest "not built yet," not a placeholder that silently no-ops. */
  supportsCreation: boolean;
  /** Whether this plugin can turn free text + an existing spec into a revision — same honesty rule as above. */
  supportsRevision: boolean;
  parseCreation?(text: string): DesignSpecification | null;
  parseRevision?(text: string, currentSpec: DesignSpecification): RevisionResult | null;
}
