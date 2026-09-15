import { describe, it, expect } from "vitest";
import { requireId, MissingRequiredIdError } from "./db-safety";

describe("requireId", () => {
  it("returns the value when it's a non-empty string", () => {
    expect(requireId("abc123", "projectId")).toBe("abc123");
  });

  it("throws MissingRequiredIdError for undefined — the exact shape of the real incident", () => {
    let captured: string | undefined;
    expect(() => requireId(captured, "otherProjectId")).toThrow(MissingRequiredIdError);
  });

  it("throws for null and for an empty string too", () => {
    expect(() => requireId(null, "projectId")).toThrow(MissingRequiredIdError);
    expect(() => requireId("", "projectId")).toThrow(MissingRequiredIdError);
  });

  it("includes the label in the error message, so a failure points at which id was missing", () => {
    try {
      requireId(undefined, "otherProjectId");
      throw new Error("should have thrown");
    } catch (e) {
      expect((e as Error).message).toContain("otherProjectId");
    }
  });
});
