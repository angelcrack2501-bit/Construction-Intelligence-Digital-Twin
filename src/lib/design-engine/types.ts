/**
 * Design Specification Engine — the domain-agnostic structure a conversation
 * with the AI Copilot produces BEFORE anything is turned into geometry.
 *
 * WHY THIS EXISTS (see the Sept 2026 checkpoint's Phase 1 brief): today,
 * turning an idea into a 3D twin has no intermediate, reviewable, versioned
 * artifact — a unit's shape comes straight from Prisma's Element/Room rows
 * (construction-specific) or a hand-authored Blender file. Neither is
 * something a user could describe in conversation, see a 2D preview of,
 * revise, and approve. `DesignSpecification` is that missing artifact.
 *
 * DELIBERATELY NOT CONSTRUCTION-SPECIFIC: nothing here mentions "Tower",
 * "Floor", or "Unit". A `DesignSpecification` can describe an apartment
 * layout today and a robot or a stage set tomorrow using the exact same
 * shape — `components` is a generic tree of typed, dimensioned, related
 * parts; what a "room" or an "arm" IS is just a `type` string plus whatever
 * a domain-specific renderer/parser chooses to do with it (see
 * preview-2d.ts and nl-parser.ts, which DO make apartment-specific choices,
 * but as one interpreter of this generic structure, not baked into it).
 *
 * Zod schemas double as runtime validation at the one real trust boundary
 * this engine has (user-authored/AI-produced JSON before it's persisted) —
 * this project has had an unused `zod` dependency since its first commit
 * (flagged in the Sept 2026 audit as dead weight); this is the first real
 * use of it, and deliberately so: a DesignSpecification is exactly the kind
 * of unstructured-input-becoming-structured-data boundary Zod is for.
 */
import { z } from "zod";

export const LengthUnitSchema = z.enum(["m", "cm", "mm"]);
export type LengthUnit = z.infer<typeof LengthUnitSchema>;

export const DimensionsSchema = z.object({
  width: z.number().positive(),
  length: z.number().positive(),
  height: z.number().positive().optional(),
  unit: LengthUnitSchema.default("m"),
});
export type Dimensions = z.infer<typeof DimensionsSchema>;

export const Position2DSchema = z.object({ x: z.number(), y: z.number() });
export type Position2D = z.infer<typeof Position2DSchema>;

/**
 * One part of a design — deliberately loose on `type` (a plain string, not
 * an enum) so the same schema serves "room"/"wall"/"door"/"window" today and
 * "head"/"torso"/"arm" for a future robot domain without a schema change.
 * Nesting via `components` lets a room contain its own walls/openings.
 */
export interface DesignComponent {
  id: string;
  type: string;
  label: string;
  dimensions?: Dimensions;
  position?: Position2D;
  materialRef?: string;
  components?: DesignComponent[];
  metadata?: Record<string, unknown>;
}

export const DesignComponentSchema: z.ZodType<DesignComponent> = z.lazy(() =>
  z.object({
    id: z.string().min(1),
    type: z.string().min(1),
    label: z.string().min(1),
    dimensions: DimensionsSchema.optional(),
    position: Position2DSchema.optional(),
    materialRef: z.string().optional(),
    components: z.array(DesignComponentSchema).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
);

export const SpatialRelationSchema = z.enum(["adjacent_to", "contains", "aligned_with", "opposite_to"]);
export type SpatialRelation = z.infer<typeof SpatialRelationSchema>;

export const SpatialConstraintSchema = z.object({
  subject: z.string().min(1),
  relation: SpatialRelationSchema,
  object: z.string().min(1),
});
export type SpatialConstraint = z.infer<typeof SpatialConstraintSchema>;

/**
 * The physically-motivated material kinds the pipeline can render distinctly
 * (Fase 30 — Real Material Pipeline). Deliberately a closed, small vocabulary
 * rather than a free-form string: every kind here has a matching PBR preset
 * in material-engine.ts's MATERIAL_KIND_PRESETS AND a corresponding branch in
 * scripts/blender-generate.py's Principled BSDF setup — adding a kind here
 * without both of those would silently degrade to the generic default rather
 * than erroring, so the three lists must be extended together.
 */
export const MaterialKindSchema = z.enum(["paint", "wood", "marble", "concrete", "glass", "metal", "fabric", "ceramic"]);
export type MaterialKind = z.infer<typeof MaterialKindSchema>;

export const MaterialRefSchema = z.object({
  label: z.string().min(1),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /**
   * Optional semantic kind driving real PBR shading (roughness/metallic/
   * transmission), not just a base color swatch. Absent means "paint" (the
   * old, pre-Fase-30 behavior — flat color, no metalness/transmission) so
   * every design created before this field existed still renders exactly as
   * it did. This lives on the domain-agnostic MaterialRef (not a
   * Blender-only or Three-only type) — geometry.ts/blender-generate.py and
   * any future Three.js-side material resolver both read the same `kind`.
   */
  kind: MaterialKindSchema.optional(),
});
export type MaterialRef = z.infer<typeof MaterialRefSchema>;

/**
 * The root artifact. `domain` and `type` are both free-form strings on
 * purpose — "architecture"/"Apartment" today, "robotics"/"Robot" tomorrow —
 * the engine does not gate on a fixed list of domains. `id`/`createdAt` are
 * NOT part of this schema: those belong to the persisted `Design` row (see
 * versioning.ts) — this type is the pure content, independent of storage.
 */
export const DesignSpecificationSchema = z.object({
  domain: z.string().min(1),
  type: z.string().min(1),
  identity: z.object({ name: z.string().min(1), description: z.string().optional() }),
  dimensions: DimensionsSchema.optional(),
  components: z.array(DesignComponentSchema).default([]),
  relationships: z.array(SpatialConstraintSchema).default([]),
  materials: z.record(z.string(), MaterialRefSchema).default({}),
  /**
   * Fase 9 — semantic material assignment: `"<componentId>.<surface>"` ->
   * a key into `materials`. Additive and optional so every spec created
   * before this field existed still validates unchanged (backward
   * compatible, per the brief's explicit requirement not to break the
   * existing per-unit material switcher this sits alongside). A room
   * component itself has no separate floor/wall sub-components in
   * `components` — surfaces are synthesized by geometry.ts — so this map is
   * how "kitchen.floor" resolves to a specific piece of generated geometry
   * without inventing fake nested components just to hang a material off.
   */
  surfaceMaterials: z.record(z.string(), z.string()).default({}),
  style: z.object({ keywords: z.array(z.string()).default([]), referenceImageUrl: z.string().url().optional() }).optional(),
  behaviors: z.array(z.string()).default([]),
  metadata: z.record(z.string(), z.unknown()).default({}),
});
export type DesignSpecification = z.infer<typeof DesignSpecificationSchema>;

export function parseDesignSpecification(input: unknown): DesignSpecification {
  return DesignSpecificationSchema.parse(input);
}

export function findComponent(spec: DesignSpecification, id: string): DesignComponent | null {
  function search(components: DesignComponent[]): DesignComponent | null {
    for (const c of components) {
      if (c.id === id) return c;
      if (c.components) {
        const found = search(c.components);
        if (found) return found;
      }
    }
    return null;
  }
  return search(spec.components);
}
