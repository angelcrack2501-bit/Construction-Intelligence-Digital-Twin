import type { DomainPlugin } from "./types";
import { parseApartmentIntent, parseApartmentRevision, parseMaterialAssignment } from "../design-engine/nl-parser";

const COMPONENT_LABELS: Record<string, string> = { room: "Habitación", wall: "Muro", door: "Puerta", window: "Ventana" };

/** Wraps the existing apartment nl-parser (built in Fase 1-9) as a DomainPlugin — no new parsing logic, just the registry-facing shape. */
export const constructionPlugin: DomainPlugin = {
  id: "construction",
  domains: ["architecture"],
  describeComponentType: (type) => COMPONENT_LABELS[type] ?? type,
  supportsCreation: true,
  supportsRevision: true,
  parseCreation: parseApartmentIntent,
  parseRevision: (text, spec) => parseApartmentRevision(text, spec) ?? parseMaterialAssignment(text, spec),
};
