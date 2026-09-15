/**
 * Builds a Scene Graph (Fase 12) from a GeometrySpecification (Fase 8) plus
 * the DesignSpecification it came from — the geometry tree alone has no
 * relations (a wall's GeometryNode doesn't know it's "contained by" its
 * room), so this is where that semantic layer gets added, and where a
 * default sun light + a framing camera get attached (every scene needs
 * SOME light/camera to be renderable, and inventing a sensible default here
 * is honest — it's clearly a default, not a claim that the user configured
 * lighting).
 */
import type { GeometryNode, GeometrySpecification } from "../design-engine/geometry";
import type { DesignSpecification } from "../design-engine/types";
import type { Scene, SceneEntity, SceneLight, SceneCamera, SceneRelation } from "./types";

function convertNode(node: GeometryNode, parentId: string | null): SceneEntity {
  const relations: SceneRelation[] = [];
  if (parentId) relations.push({ type: "parent", targetId: parentId }, { type: "locatedIn", targetId: parentId });

  return {
    id: node.id,
    type: node.primitive === "group" ? "group" : node.label,
    label: node.label,
    transform: node.transform,
    materialRef: node.materialRef,
    relations,
    children: node.children.map((c) => convertNode(c, node.id)),
  };
}

/** Adds a "contains" relation from every group entity to each of its direct children — the inverse of the child's own "parent" relation, so a caller can walk either direction without re-deriving it. */
function addContainsRelations(entity: SceneEntity): SceneEntity {
  const children = entity.children.map(addContainsRelations);
  const containsRelations: SceneRelation[] = children.map((c) => ({ type: "contains", targetId: c.id }));
  return { ...entity, relations: [...entity.relations, ...containsRelations], children };
}

function defaultLights(): SceneLight[] {
  return [
    { id: "light.ambient", kind: "ambient", color: "#ffffff", intensity: 0.6 },
    { id: "light.sun", kind: "directional", color: "#fff1e0", intensity: 0.9, position: [6, 10, 4] },
  ];
}

function defaultCamera(spec: DesignSpecification): SceneCamera {
  const footprint = spec.dimensions ?? { width: 10, length: 10 };
  const distance = Math.max(footprint.width, footprint.length) * 0.9;
  return { id: "camera.default", position: [distance, distance * 0.8, distance], lookAt: [footprint.width / 2, 0, footprint.length / 2], fov: 45 };
}

/** Builds one Scene from a design's geometry — the Fase 12 entry point every domain (construction today, creative later) shares. */
export function buildSceneFromGeometry(geometry: GeometrySpecification, spec: DesignSpecification): Scene {
  const rootEntities = geometry.root.children.map((c) => addContainsRelations(convertNode(c, null)));
  return {
    id: `scene.${spec.identity.name.toLowerCase().replace(/\s+/g, "_")}`,
    name: spec.identity.name,
    domain: geometry.domain,
    entities: rootEntities,
    lights: defaultLights(),
    cameras: [defaultCamera(spec)],
    environment: spec.style ? { keywords: spec.style.keywords } : undefined,
  };
}
