/**
 * Design Versioning — Phase 2 of the Design Specification Engine. A
 * `Design` row is immutable once created: revising one NEVER updates it in
 * place, it creates a new row chained via `parentVersionId`. This is what
 * "the user can change a proposal without destroying the previous one"
 * actually means in persistence terms — the guarantee lives in this file's
 * functions never calling `prisma.design.update()` on `specJson`, not in a
 * comment asking callers to be careful.
 */
import { prisma } from "../prisma";
import { parseDesignSpecification, type DesignSpecification } from "./types";
import { compareDesignSpecs, type DesignDiff } from "./comparison";

export type DesignStatus = "DRAFT" | "REVIEW" | "APPROVED" | "REJECTED";

export interface DesignRecord {
  id: string;
  projectId: string;
  parentVersionId: string | null;
  version: number;
  status: DesignStatus;
  domain: string;
  type: string;
  name: string;
  spec: DesignSpecification;
  changeSummary: string | null;
  createdAt: string;
}

function toRecord(row: {
  id: string;
  projectId: string;
  parentVersionId: string | null;
  version: number;
  status: string;
  domain: string;
  type: string;
  name: string;
  specJson: string;
  changeSummary: string | null;
  createdAt: Date;
}): DesignRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    parentVersionId: row.parentVersionId,
    version: row.version,
    status: row.status as DesignStatus,
    domain: row.domain,
    type: row.type,
    name: row.name,
    spec: parseDesignSpecification(JSON.parse(row.specJson)),
    changeSummary: row.changeSummary,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Creates version 1 of a new design (no parent). Always starts DRAFT — nothing skips review by construction. */
export async function createDesign(projectId: string, spec: DesignSpecification): Promise<DesignRecord> {
  const validated = parseDesignSpecification(spec);
  const row = await prisma.design.create({
    data: {
      projectId,
      version: 1,
      status: "DRAFT",
      domain: validated.domain,
      type: validated.type,
      name: validated.identity.name,
      specJson: JSON.stringify(validated),
    },
  });
  return toRecord(row);
}

/** Creates the next version in an existing design's chain. The previous row is untouched — this is an insert, never an update. */
export async function reviseDesign(previousDesignId: string, spec: DesignSpecification, changeSummary?: string): Promise<DesignRecord> {
  const previous = await prisma.design.findUniqueOrThrow({ where: { id: previousDesignId } });
  const validated = parseDesignSpecification(spec);
  const row = await prisma.design.create({
    data: {
      projectId: previous.projectId,
      parentVersionId: previous.id,
      version: previous.version + 1,
      status: "DRAFT",
      domain: validated.domain,
      type: validated.type,
      name: validated.identity.name,
      specJson: JSON.stringify(validated),
      changeSummary,
    },
  });
  return toRecord(row);
}

export async function setDesignStatus(designId: string, status: DesignStatus): Promise<DesignRecord> {
  const row = await prisma.design.update({ where: { id: designId }, data: { status } });
  return toRecord(row);
}

export const approveDesign = (designId: string) => setDesignStatus(designId, "APPROVED");
export const rejectDesign = (designId: string) => setDesignStatus(designId, "REJECTED");
export const submitDesignForReview = (designId: string) => setDesignStatus(designId, "REVIEW");

/** Full version chain for a design (any version's id), oldest first — walks both up to the root and down through every revision, not just this row's direct parent/children. */
export async function getDesignHistory(designId: string): Promise<DesignRecord[]> {
  const seed = await prisma.design.findUnique({ where: { id: designId } });
  if (!seed) return [];
  // SQLite/Prisma has no recursive CTE helper here, and a design's chain
  // length is always small (a handful of revisions, not thousands) — a
  // plain in-memory walk over this one project's rows is simpler and just
  // as correct as a recursive query would be at this scale.
  const projectRows = await prisma.design.findMany({ where: { projectId: seed.projectId } });
  const byId = new Map(projectRows.map((d) => [d.id, d]));

  let root = seed;
  while (root.parentVersionId && byId.has(root.parentVersionId)) root = byId.get(root.parentVersionId)!;

  const chain: typeof seed[] = [];
  let current: typeof seed | undefined = root;
  while (current) {
    chain.push(current);
    current = projectRows.find((d) => d.parentVersionId === current!.id);
  }
  return chain.map(toRecord);
}

export async function getDesign(designId: string): Promise<DesignRecord | null> {
  const row = await prisma.design.findUnique({ where: { id: designId } });
  return row ? toRecord(row) : null;
}

/** The newest version of every independent design chain in a project — i.e. rows that are nobody's parent, so a project with 3 revisions of "Apartment A" shows one row, not three. */
export async function listLatestDesignsForProject(projectId: string): Promise<DesignRecord[]> {
  const all = await prisma.design.findMany({ where: { projectId }, orderBy: { version: "asc" } });
  const isSomeonesParent = new Set(all.map((d) => d.parentVersionId).filter((id): id is string => id !== null));
  return all.filter((d) => !isSomeonesParent.has(d.id)).map(toRecord);
}

export class DesignNotApprovedError extends Error {
  constructor(designId: string, status: string) {
    super(`Design ${designId} is not APPROVED (status: ${status}) — geometry/asset generation requires an approved design.`);
    this.name = "DesignNotApprovedError";
  }
}

/** The enforcement point for "never generate the definitive 3D asset from an unapproved design" — not yet called from anywhere (geometry generation isn't built this phase), but this is where that gate belongs once it is. */
export function assertApproved(design: DesignRecord): void {
  if (design.status !== "APPROVED") throw new DesignNotApprovedError(design.id, design.status);
}

/** "Design A vs Design B" (Fase 11) — fetches two designs by id (any version of any chain, not necessarily related to each other) and returns their structural diff. */
export async function compareDesigns(designIdA: string, designIdB: string): Promise<{ a: DesignRecord; b: DesignRecord; diff: DesignDiff }> {
  const [a, b] = await Promise.all([getDesign(designIdA), getDesign(designIdB)]);
  if (!a) throw new Error(`Design ${designIdA} not found.`);
  if (!b) throw new Error(`Design ${designIdB} not found.`);
  return { a, b, diff: compareDesignSpecs(a.spec, b.spec) };
}
