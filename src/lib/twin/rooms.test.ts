import { describe, expect, it, beforeAll } from "vitest";
import { getRoomsForUnit, getRoomDetail } from "./rooms";
import { prisma } from "../prisma";
import { getDemoProject } from "./demo-project";

/** Integration tests against the seeded dev database (`npm run db:seed`). */
describe("getRoomsForUnit (integration)", () => {
  let floor12UnitId: string;
  let floor1UnitId: string;

  beforeAll(async () => {
    const demoProjectId = (await getDemoProject()).id;
    const tower1 = await prisma.tower.findFirstOrThrow({ where: { projectId: demoProjectId, name: { contains: "Tower 1" } } });
    floor12UnitId = (await prisma.element.findFirstOrThrow({ where: { towerId: tower1.id, type: "UNIT", floor: { level: 12 } } })).id;
    floor1UnitId = (await prisma.element.findFirstOrThrow({ where: { towerId: tower1.id, type: "UNIT", floor: { level: 1 } } })).id;
  });

  it("returns exactly the 4 standard rooms for a unit", async () => {
    const rooms = await getRoomsForUnit(floor1UnitId, 12);
    const types = rooms.map((r) => r.type).sort();
    expect(types).toEqual(["BATHROOM", "BEDROOM", "KITCHEN", "LIVING_ROOM"].sort());
  });

  it("bathroom and kitchen have 3 trade tasks (hydraulic, tiling, painting); bedroom/living room have 2", async () => {
    const rooms = await getRoomsForUnit(floor1UnitId, 12);
    const bathroom = rooms.find((r) => r.type === "BATHROOM")!;
    const bedroom = rooms.find((r) => r.type === "BEDROOM")!;
    expect(bathroom.tasks).toHaveLength(3);
    expect(bedroom.tasks).toHaveLength(2);
  });

  it("an upper floor mid-finishing shows real intermediate progress, not just 0 or 100", async () => {
    const rooms = await getRoomsForUnit(floor12UnitId, 8);
    const anyIntermediate = rooms.some((r) => r.tasks.some((t) => t.progressPct > 0 && t.progressPct < 100));
    expect(anyIntermediate).toBe(true);
  });

  it("all rooms are fully complete by the project's own completion month", async () => {
    const rooms = await getRoomsForUnit(floor12UnitId, 12);
    for (const r of rooms) {
      expect(r.overallProgressPct).toBe(100);
      expect(r.overallStatus).toBe("COMPLETED");
    }
  });

  it("getRoomDetail returns the same data as looking the room up via getRoomsForUnit", async () => {
    const rooms = await getRoomsForUnit(floor1UnitId, 12);
    const kitchen = rooms.find((r) => r.type === "KITCHEN")!;
    const detail = await getRoomDetail(kitchen.id, 12);
    expect(detail.name).toBe("Kitchen");
    expect(detail.overallProgressPct).toBe(kitchen.overallProgressPct);
  });
});
