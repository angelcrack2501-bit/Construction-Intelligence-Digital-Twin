import { describe, it, expect } from "vitest";
import { getPluginForDomain, listDomainPlugins } from "./registry";

describe("Domain Plugin registry (Fase 16)", () => {
  it("registers exactly construction and creative — no fabricated plugins for unimplemented verticals", () => {
    const plugins = listDomainPlugins();
    expect(plugins.map((p) => p.id).sort()).toEqual(["construction", "creative"]);
  });

  it("resolves the construction plugin for the architecture domain, with a real, working parser", () => {
    const plugin = getPluginForDomain("architecture")!;
    expect(plugin.id).toBe("construction");
    expect(plugin.supportsCreation).toBe(true);
    const spec = plugin.parseCreation!("Quiero un apartamento de 2 habitaciones en 8x10 metros");
    expect(spec).not.toBeNull();
    expect(spec!.components.length).toBeGreaterThan(0);
  });

  it("resolves the creative plugin for both 'creative' and 'robotics' domains", () => {
    expect(getPluginForDomain("creative")!.id).toBe("creative");
    expect(getPluginForDomain("robotics")!.id).toBe("creative");
  });

  it("honestly reports the creative plugin has no NL parser yet, rather than faking one", () => {
    const plugin = getPluginForDomain("creative")!;
    expect(plugin.supportsCreation).toBe(false);
    expect(plugin.supportsRevision).toBe(false);
    expect(plugin.parseCreation).toBeUndefined();
  });

  it("returns null for an unregistered domain instead of guessing a plugin", () => {
    expect(getPluginForDomain("industrial")).toBeNull();
    expect(getPluginForDomain("medical")).toBeNull();
  });

  it("describeComponentType falls back to the raw type for an unknown component type", () => {
    const plugin = getPluginForDomain("architecture")!;
    expect(plugin.describeComponentType("room")).toBe("Habitación");
    expect(plugin.describeComponentType("something_unknown")).toBe("something_unknown");
  });
});
