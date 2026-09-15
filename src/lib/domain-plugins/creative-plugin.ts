import type { DomainPlugin } from "./types";

const COMPONENT_LABELS: Record<string, string> = { head: "Cabeza", torso: "Torso", arm: "Brazo", legs: "Piernas", robot: "Robot", humanoid: "Humanoide", environment: "Entorno" };

/**
 * The creative domain plugin — honestly scoped. It supports everything the
 * DOMAIN-AGNOSTIC core already does for a "creative"/"robotics" spec
 * (schema validation, geometry conversion via geometry.ts's generic
 * converter, Scene Graph building — see creative-world.test.ts, which
 * exercises exactly this path). What it does NOT have is its own natural-
 * language parser (`supportsCreation`/`supportsRevision: false`) — nobody
 * has built "quiero un robot con brazos más largos" -> DesignSpecification
 * yet. That's a real, disclosed gap, not something faked by reusing the
 * apartment parser's vocabulary on unrelated text.
 */
export const creativePlugin: DomainPlugin = {
  id: "creative",
  domains: ["creative", "robotics"],
  describeComponentType: (type) => COMPONENT_LABELS[type] ?? type,
  supportsCreation: false,
  supportsRevision: false,
};
