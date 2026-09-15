import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { readGlbNodeNames } from "./glb-inspect";
import { classifyApartmentNode } from "./scene-object";

const GLB_PATH = path.resolve(__dirname, "../../../public/models/gemelo_digital_demo.glb");

describe("classifyApartmentNode", () => {
  it("gives stable, deterministic objectIds independent of call order", () => {
    const a = classifyApartmentNode("A_Bano_Lavamanos");
    const b = classifyApartmentNode("A_Bano_Lavamanos");
    expect(a).toEqual(b);
    expect(a.objectId).toBe("apartment.A.bano_lavamanos");
  });

  it("maps bathroom objects to BATHROOM, distinguishing walls from fixtures", () => {
    expect(classifyApartmentNode("B_Bano_MuroNorte_A")).toMatchObject({ category: "wall", roomHint: "BATHROOM", materialSlot: "wall" });
    expect(classifyApartmentNode("B_Bano_Lavamanos")).toMatchObject({ category: "fixture", roomHint: "BATHROOM", materialSlot: null });
  });

  it("maps every bedroom-hinted object (including multiple physical bedrooms) to the single Prisma BEDROOM room", () => {
    for (const name of ["C_Cama_Ppal_Colchon", "C_Cama_Sec1_Cabecera", "C_Cama_Sec2_Mesita_1", "C_Closet_Ppal", "C_Escritorio_Sec1_Silla"]) {
      expect(classifyApartmentNode(name).roomHint).toBe("BEDROOM");
    }
  });

  it("maps kitchen countertops to the cabinetry material slot, distinct from generic kitchen furniture", () => {
    expect(classifyApartmentNode("A_Cocina_Cubierta")).toMatchObject({ roomHint: "KITCHEN", materialSlot: "cabinetry" });
    expect(classifyApartmentNode("A_Cocina_Alacena")).toMatchObject({ roomHint: "KITCHEN", materialSlot: "cabinetry" });
  });

  it("maps living-room furniture (sofa, table, TV, balcony, plants) to LIVING_ROOM", () => {
    for (const name of ["A_Sofa_Base", "A_Mesa_Tapa", "C_TV_Mueble", "A_Balcon_Mesa", "B_Planta_Sala_Follaje", "C_Reposera_0"]) {
      expect(classifyApartmentNode(name).roomHint).toBe("LIVING_ROOM");
    }
  });

  it("leaves shared structure (perimeter walls, the unit floor slab, balcony railing) without a room binding", () => {
    for (const name of ["A_Muro_Este", "B_Div_Norte_A", "A_Baranda_Pasamanos", "C_Pasillo_Muro_Ppal_A"]) {
      expect(classifyApartmentNode(name)).toMatchObject({ category: "wall", roomHint: null, materialSlot: "wall" });
    }
    expect(classifyApartmentNode("B_Piso")).toMatchObject({ category: "floor", roomHint: null, materialSlot: "floor" });
  });

  it("leaves the pool as a selectable amenity, not bound to any Prisma room (Room has no POOL type)", () => {
    expect(classifyApartmentNode("C_Piscina_Agua")).toMatchObject({ category: "amenity", roomHint: null, selectable: true });
  });

  it("marks Blender's baked-in lighting rigs as catalogued but not selectable", () => {
    for (const name of ["Sol_atardecer", "Relleno_nocturno", "Lampara_Interior_0"]) {
      expect(classifyApartmentNode(name)).toMatchObject({ category: "light", selectable: false });
    }
  });

  it("distinguishes Blender's mirrored-pair legs/chairs instead of colliding on '-1' vs '1'", () => {
    const ids = new Set(["A_Mesa_Pata_1_1", "A_Mesa_Pata_1_-1", "A_Mesa_Pata_-1_1", "A_Mesa_Pata_-1_-1"].map((n) => classifyApartmentNode(n).objectId));
    expect(ids.size).toBe(4);
  });
});

describe("gemelo_digital_demo.glb regression coverage", () => {
  // This is the regression test for the exact bug the Sept 2026 audit found:
  // a Blender re-export (or a future asset) can silently drop objects from
  // classification with no build-time signal. If this test ever fails, it
  // means the shipped .glb now contains a node name the classifier's RULES
  // don't recognize, or two distinct nodes now collide on the same objectId
  // — either way, some object in the interior view has silently become
  // unaddressable, exactly like the original regression.
  const hasGlb = fs.existsSync(GLB_PATH);
  it.skipIf(!hasGlb)("classifies every node in the real asset with a unique, stable objectId", () => {
    const buf = fs.readFileSync(GLB_PATH);
    const names = readGlbNodeNames(buf);
    expect(names.length).toBeGreaterThan(0);

    const seen = new Map<string, string>();
    for (const name of names) {
      const descriptor = classifyApartmentNode(name);
      expect(descriptor.objectId, `objectId for "${name}" must be non-empty`).toBeTruthy();
      const existing = seen.get(descriptor.objectId);
      expect(existing, `objectId collision: "${name}" and "${existing}" both classify to ${descriptor.objectId}`).toBeUndefined();
      seen.set(descriptor.objectId, name);
    }
  });
});
