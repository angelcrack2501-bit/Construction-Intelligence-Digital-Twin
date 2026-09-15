import { describe, it, expect } from "vitest";
import { resolveRoomReference } from "./entity-resolution";

describe("resolveRoomReference", () => {
  it("resolves the master bedroom in Spanish and English phrasing", () => {
    expect(resolveRoomReference("cambia la pared de la habitación principal a gris")).toBe("BEDROOM");
    expect(resolveRoomReference("show me the master bedroom")).toBe("BEDROOM");
  });

  it("resolves kitchen, bathroom, and living room", () => {
    expect(resolveRoomReference("resalta la cocina")).toBe("KITCHEN");
    expect(resolveRoomReference("go to the bathroom")).toBe("BATHROOM");
    expect(resolveRoomReference("muéstrame la sala")).toBe("LIVING_ROOM");
  });

  it("returns null when no room is referenced, rather than guessing", () => {
    expect(resolveRoomReference("cambia el piso a madera oscura")).toBeNull();
  });
});
