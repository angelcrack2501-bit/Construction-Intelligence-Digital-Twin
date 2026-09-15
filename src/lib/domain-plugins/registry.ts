import type { DomainPlugin } from "./types";
import { constructionPlugin } from "./construction-plugin";
import { creativePlugin } from "./creative-plugin";

const PLUGINS: DomainPlugin[] = [constructionPlugin, creativePlugin];

/** Returns the plugin registered for a DesignSpecification.domain value, or null if none is — an unregistered domain (e.g. "industrial") is a real, honest gap, never silently handled by the wrong plugin. */
export function getPluginForDomain(domain: string): DomainPlugin | null {
  return PLUGINS.find((p) => p.domains.includes(domain)) ?? null;
}

export function listDomainPlugins(): DomainPlugin[] {
  return PLUGINS;
}
