import { describe, it, expect } from "vitest";
import { parseApartmentIntent, parseApartmentRevision, parseMaterialAssignment } from "./nl-parser";

describe("parseApartmentIntent", () => {
  it("parses the brief's exact example sentence", () => {
    const spec = parseApartmentIntent("Quiero un apartamento de 3 habitaciones en 8 x 15 metros.");
    expect(spec).not.toBeNull();
    expect(spec!.dimensions).toEqual({ width: 8, length: 15, unit: "m" });
    // 3 bedrooms + living room + kitchen + bathroom = 6 components
    expect(spec!.components).toHaveLength(6);
    expect(spec!.components.map((c) => c.id)).toEqual(["living_room", "kitchen", "bathroom", "bedroom_1", "bedroom_2", "bedroom_3"]);
  });

  it("accepts loose phrasing — word numbers, 'por' instead of 'x', a decimal footprint", () => {
    const spec = parseApartmentIntent("quiero un depa de dos cuartos, 6.5 por 9 metros");
    expect(spec).not.toBeNull();
    expect(spec!.dimensions).toEqual({ width: 6.5, length: 9, unit: "m" });
    expect(spec!.components.filter((c) => c.id.startsWith("bedroom"))).toHaveLength(2);
  });

  it("allocates every room's area within the declared footprint, not an arbitrary fixed size", () => {
    const small = parseApartmentIntent("apartamento de 1 habitación en 5x6 metros")!;
    const large = parseApartmentIntent("apartamento de 1 habitación en 12x18 metros")!;
    const smallLiving = small.components.find((c) => c.id === "living_room")!.dimensions!;
    const largeLiving = large.components.find((c) => c.id === "living_room")!.dimensions!;
    expect(largeLiving.width * largeLiving.length).toBeGreaterThan(smallLiving.width * smallLiving.length);
  });

  it("returns null rather than guessing when the bedroom count is missing", () => {
    expect(parseApartmentIntent("quiero un apartamento en 8x15 metros")).toBeNull();
  });

  it("returns null rather than guessing when the footprint is missing", () => {
    expect(parseApartmentIntent("quiero un apartamento de 3 habitaciones")).toBeNull();
  });

  it("returns null for a sentence with no apartment-domain trigger at all", () => {
    expect(parseApartmentIntent("cambia el piso a madera oscura")).toBeNull();
  });
});

describe("parseApartmentRevision", () => {
  const base = parseApartmentIntent("apartamento de 2 habitaciones en 8x12 metros")!;

  it("resolves 'la sala' to the actual living_room component and grows it", () => {
    const result = parseApartmentRevision("haz la sala más grande", base);
    expect(result).not.toBeNull();
    const before = base.components.find((c) => c.id === "living_room")!.dimensions!;
    const after = result!.spec.components.find((c) => c.id === "living_room")!.dimensions!;
    expect(after.width).toBeGreaterThan(before.width);
    expect(after.length).toBeGreaterThan(before.length);
  });

  it("shrinks on the opposite instruction", () => {
    const result = parseApartmentRevision("la cocina más pequeña por favor", base);
    const before = base.components.find((c) => c.id === "kitchen")!.dimensions!;
    const after = result!.spec.components.find((c) => c.id === "kitchen")!.dimensions!;
    expect(after.width).toBeLessThan(before.width);
  });

  it("only touches the targeted room, leaving every other component's dimensions untouched", () => {
    const result = parseApartmentRevision("haz la sala más grande", base)!;
    const kitchenBefore = base.components.find((c) => c.id === "kitchen")!.dimensions;
    const kitchenAfter = result.spec.components.find((c) => c.id === "kitchen")!.dimensions;
    expect(kitchenAfter).toEqual(kitchenBefore);
  });

  it("resolves 'habitación principal' specifically to bedroom_1, not just any bedroom", () => {
    const threeBed = parseApartmentIntent("apartamento de 3 habitaciones en 10x14 metros")!;
    const result = parseApartmentRevision("agranda la habitación principal", threeBed)!;
    const bedroom1After = result.spec.components.find((c) => c.id === "bedroom_1")!.dimensions!;
    const bedroom1Before = threeBed.components.find((c) => c.id === "bedroom_1")!.dimensions!;
    const bedroom2After = result.spec.components.find((c) => c.id === "bedroom_2")!.dimensions!;
    const bedroom2Before = threeBed.components.find((c) => c.id === "bedroom_2")!.dimensions!;
    expect(bedroom1After.width).toBeGreaterThan(bedroom1Before.width);
    expect(bedroom2After).toEqual(bedroom2Before);
  });

  it("returns null when no direction is recognized", () => {
    expect(parseApartmentRevision("me gusta la sala", base)).toBeNull();
  });

  it("returns null when the referenced room doesn't exist in this spec", () => {
    const oneBed = parseApartmentIntent("apartamento de 1 habitación en 8x10 metros")!;
    expect(parseApartmentRevision("haz la habitación 2 más grande", oneBed)).toBeNull();
  });
});

describe("parseMaterialAssignment (Fase 9)", () => {
  const base = parseApartmentIntent("apartamento de 2 habitaciones en 8x12 metros")!;

  it("resolves room + surface + color and assigns a real semantic material", () => {
    const result = parseMaterialAssignment("el piso de la cocina a mármol", base);
    expect(result).not.toBeNull();
    expect(result!.spec.surfaceMaterials["kitchen.floor"]).toBeDefined();
    const key = result!.spec.surfaceMaterials["kitchen.floor"];
    expect(result!.spec.materials[key]).toEqual({ label: "Mármol", colorHex: "#e5e0d8", kind: "marble" });
  });

  it("works with the surface phrase before the room ('cambia la pared de la sala a gris')", () => {
    const result = parseMaterialAssignment("cambia la pared de la sala a gris", base);
    const key = result!.spec.surfaceMaterials["living_room.wall"];
    expect(result!.spec.materials[key].label).toBe("Gris");
  });

  it("returns null when the color isn't in the recognized vocabulary — never guesses a color", () => {
    expect(parseMaterialAssignment("el piso de la cocina a un color bonito", base)).toBeNull();
  });

  it("returns null when no surface is mentioned at all", () => {
    expect(parseMaterialAssignment("la cocina a mármol", base)).toBeNull();
  });

  it("does not resize the room — a material command only ever changes surfaceMaterials/materials", () => {
    const result = parseMaterialAssignment("el piso de la cocina a mármol", base)!;
    const before = base.components.find((c) => c.id === "kitchen")!.dimensions;
    const after = result.spec.components.find((c) => c.id === "kitchen")!.dimensions;
    expect(after).toEqual(before);
  });

  it("recognizes 'vidrio' as the glass material kind, not just a color (Fase 30)", () => {
    const result = parseMaterialAssignment("la pared de la sala a vidrio", base)!;
    const key = result.spec.surfaceMaterials["living_room.wall"];
    expect(result.spec.materials[key]).toEqual({ label: "Vidrio", colorHex: "#cfe8e8", kind: "glass" });
  });

  it("recognizes 'metal'/'acero' as the metal material kind", () => {
    const result = parseMaterialAssignment("el mesón de la cocina a acero", base)!;
    const key = result.spec.surfaceMaterials["kitchen.cabinetry"];
    expect(result.spec.materials[key].kind).toBe("metal");
  });

  it("plain colors (gris/blanco/negro/beige) still carry no kind — they default to paint via resolveMaterialPreset", () => {
    const result = parseMaterialAssignment("cambia la pared de la sala a gris", base)!;
    const key = result.spec.surfaceMaterials["living_room.wall"];
    expect(result.spec.materials[key].kind).toBeUndefined();
  });
});
