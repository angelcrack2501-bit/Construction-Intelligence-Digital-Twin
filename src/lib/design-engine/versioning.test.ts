import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { prisma } from "../prisma";
import { getDemoProject } from "../twin/demo-project";
import {
  createDesign,
  reviseDesign,
  approveDesign,
  rejectDesign,
  getDesignHistory,
  listLatestDesignsForProject,
  assertApproved,
  DesignNotApprovedError,
  compareDesigns,
} from "./versioning";
import type { DesignSpecification } from "./types";

const baseSpec: DesignSpecification = {
  domain: "architecture",
  type: "Apartment",
  identity: { name: "Apartamento 3 habitaciones" },
  dimensions: { width: 8, length: 15, unit: "m" },
  components: [{ id: "living_room", type: "room", label: "Sala", dimensions: { width: 4, length: 5, unit: "m" } }],
  relationships: [],
  materials: {},
  surfaceMaterials: {},
  behaviors: [],
  metadata: {},
};

describe("Design versioning (integration)", () => {
  let projectId: string;
  const createdIds: string[] = [];

  beforeAll(async () => {
    projectId = (await getDemoProject()).id;
  });

  afterEach(async () => {
    while (createdIds.length) {
      const id = createdIds.pop()!;
      await prisma.design.delete({ where: { id } }).catch(() => {});
    }
  });

  it("creates version 1 as DRAFT with no parent", async () => {
    const design = await createDesign(projectId, baseSpec);
    createdIds.push(design.id);
    expect(design.version).toBe(1);
    expect(design.status).toBe("DRAFT");
    expect(design.parentVersionId).toBeNull();
    expect(design.spec.components[0].id).toBe("living_room");
  });

  it("revising a design creates a NEW row and leaves the previous one unchanged", async () => {
    const v1 = await createDesign(projectId, baseSpec);
    createdIds.push(v1.id);

    const biggerLivingRoom: DesignSpecification = {
      ...baseSpec,
      components: [{ ...baseSpec.components[0], dimensions: { width: 6, length: 7, unit: "m" } }],
    };
    const v2 = await reviseDesign(v1.id, biggerLivingRoom, "Sala más grande");
    createdIds.push(v2.id);

    expect(v2.version).toBe(2);
    expect(v2.parentVersionId).toBe(v1.id);
    expect(v2.spec.components[0].dimensions?.width).toBe(6);

    // v1 must still exist, untouched, with its original (smaller) dimensions.
    const v1Reloaded = await prisma.design.findUniqueOrThrow({ where: { id: v1.id } });
    const v1Spec = JSON.parse(v1Reloaded.specJson) as DesignSpecification;
    expect(v1Spec.components[0].dimensions?.width).toBe(4);
  });

  it("returns the full chain oldest-first regardless of which version id is queried", async () => {
    const v1 = await createDesign(projectId, baseSpec);
    createdIds.push(v1.id);
    const v2 = await reviseDesign(v1.id, baseSpec, "rev 2");
    createdIds.push(v2.id);
    const v3 = await reviseDesign(v2.id, baseSpec, "rev 3");
    createdIds.push(v3.id);

    for (const queryId of [v1.id, v2.id, v3.id]) {
      const history = await getDesignHistory(queryId);
      expect(history.map((d) => d.version)).toEqual([1, 2, 3]);
    }
  });

  it("lists only the latest version per chain for a project", async () => {
    const v1 = await createDesign(projectId, baseSpec);
    createdIds.push(v1.id);
    const v2 = await reviseDesign(v1.id, baseSpec, "rev 2");
    createdIds.push(v2.id);

    const latest = await listLatestDesignsForProject(projectId);
    const ids = latest.map((d) => d.id);
    expect(ids).toContain(v2.id);
    expect(ids).not.toContain(v1.id);
  });

  it("approve/reject transitions status without creating a new version", async () => {
    const v1 = await createDesign(projectId, baseSpec);
    createdIds.push(v1.id);

    const approved = await approveDesign(v1.id);
    expect(approved.status).toBe("APPROVED");
    expect(approved.version).toBe(1);

    const rejected = await rejectDesign(v1.id);
    expect(rejected.status).toBe("REJECTED");
  });

  it("assertApproved throws for anything but APPROVED — the gate before geometry generation", async () => {
    const draft = await createDesign(projectId, baseSpec);
    createdIds.push(draft.id);
    expect(() => assertApproved(draft)).toThrow(DesignNotApprovedError);

    const approved = await approveDesign(draft.id);
    expect(() => assertApproved(approved)).not.toThrow();
  });

  it("compareDesigns (Fase 11) fetches two real persisted designs and diffs their specs", async () => {
    const v1 = await createDesign(projectId, baseSpec);
    createdIds.push(v1.id);
    const biggerLivingRoom: DesignSpecification = {
      ...baseSpec,
      components: [{ ...baseSpec.components[0], dimensions: { width: 6, length: 7, unit: "m" } }],
    };
    const v2 = await reviseDesign(v1.id, biggerLivingRoom, "bigger");
    createdIds.push(v2.id);

    const { a, b, diff } = await compareDesigns(v1.id, v2.id);
    expect(a.id).toBe(v1.id);
    expect(b.id).toBe(v2.id);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].componentId).toBe("living_room");
  });

  it("compareDesigns throws for a nonexistent design id rather than comparing against nothing", async () => {
    const v1 = await createDesign(projectId, baseSpec);
    createdIds.push(v1.id);
    await expect(compareDesigns(v1.id, "nonexistent-id-xyz")).rejects.toThrow(/not found/);
  });
});
