/**
 * Reference-Driven Design — Fase 5. A reference (an image URL, or a plain
 * text description of one) is NOT allowed to become geometry directly; it
 * must first turn into structured `DesignSpecification` data (style
 * keywords, suggested components), same as everything else in this engine.
 *
 * HONESTY BOUNDARY, STATED UP FRONT: this project has no vision/image-
 * understanding API configured anywhere (see the Sept 2026 audit — zero
 * `anthropic`/`openai`/vision SDK in package.json). `DeterministicReference
 * Analyzer` is therefore real for TEXT references (keyword extraction, same
 * rule-based approach as the rest of this codebase's "AI") and explicitly
 * `capability: "unavailable"` for IMAGE references — it does NOT pretend to
 * have looked at the image. `ReferenceAnalyzer` is the seam a real vision
 * adapter would implement later without any caller-side changes.
 */
import type { DesignSpecification } from "./types";

export type ReferenceKind = "image" | "text";

export interface DesignReference {
  id: string;
  kind: ReferenceKind;
  /** Required for kind "image" — a URL the (future) vision adapter would fetch. Not analyzed by the deterministic fallback. */
  url?: string;
  /** Required for kind "text" — what the user said about the reference, e.g. "estilo industrial, tonos oscuros, mucho metal". */
  description?: string;
}

export type AnalysisCapability = "deterministic" | "vision" | "unavailable";

export interface ReferenceAnalysis {
  referenceId: string;
  capability: AnalysisCapability;
  /** Style keywords extracted (or, for "unavailable", always empty — never guessed). */
  keywords: string[];
  /** Human-readable explanation of what was (or wasn't) actually analyzed — shown to the user so capability is never silently overstated. */
  notes: string;
}

export interface ReferenceAnalyzer {
  readonly name: string;
  supports(reference: DesignReference): boolean;
  analyze(reference: DesignReference): Promise<ReferenceAnalysis>;
}

const STYLE_KEYWORDS = [
  "industrial",
  "moderno",
  "modern",
  "minimalista",
  "minimalist",
  "rústico",
  "rustic",
  "futurista",
  "futuristic",
  "clásico",
  "classic",
  "oscuro",
  "dark",
  "claro",
  "light",
  "metálico",
  "metallic",
  "madera",
  "wood",
  "elegante",
  "elegant",
  "cinematográfico",
  "cinematic",
];

/**
 * The one REAL analyzer available today: extracts style keywords from a
 * text description via a fixed vocabulary — the same regex/keyword
 * philosophy as nl-parser.ts, applied to style rather than room layout. For
 * an image reference it returns `capability: "unavailable"` rather than
 * guessing from the URL/filename, which would be indistinguishable from
 * fabrication.
 */
export class DeterministicReferenceAnalyzer implements ReferenceAnalyzer {
  readonly name = "deterministic-text-keywords";

  supports(reference: DesignReference): boolean {
    return reference.kind === "text";
  }

  async analyze(reference: DesignReference): Promise<ReferenceAnalysis> {
    if (reference.kind === "image") {
      return {
        referenceId: reference.id,
        capability: "unavailable",
        keywords: [],
        notes: "No hay un proveedor de visión configurado en este proyecto — la imagen no fue analizada. Describe la referencia en texto para extraer palabras clave de estilo.",
      };
    }
    const text = (reference.description ?? "").toLowerCase();
    const found = STYLE_KEYWORDS.filter((k) => text.includes(k));
    return {
      referenceId: reference.id,
      capability: "deterministic",
      keywords: [...new Set(found)],
      notes: found.length > 0 ? `Palabras clave de estilo reconocidas por coincidencia de vocabulario fijo (no un modelo de visión).` : "No reconocí palabras clave de estilo en esa descripción.",
    };
  }
}

/** Registry of analyzers this deployment actually has, in priority order — a caller (or a future UI) can report this honestly instead of assuming vision is available. */
export function getAvailableAnalyzers(): ReferenceAnalyzer[] {
  return [new DeterministicReferenceAnalyzer()];
}

/**
 * Picks the analyzer that actually SUPPORTS this reference kind if one
 * exists; otherwise falls through to the first available analyzer anyway
 * and lets IT explain why (e.g. DeterministicReferenceAnalyzer.analyze()
 * returns an honest "unavailable" for images even though `.supports()` is
 * false for that kind) — a generic "no analyzer" message would be a less
 * useful, less specific answer than the analyzer's own explanation.
 */
export async function analyzeReference(reference: DesignReference): Promise<ReferenceAnalysis> {
  const analyzers = getAvailableAnalyzers();
  if (analyzers.length === 0) {
    return { referenceId: reference.id, capability: "unavailable", keywords: [], notes: "No hay ningún analizador de referencias configurado en este proyecto." };
  }
  const analyzer = analyzers.find((a) => a.supports(reference)) ?? analyzers[0];
  return analyzer.analyze(reference);
}

/** Merges an analysis's extracted keywords into a spec's style — additive, never overwrites keywords already present, and never touches components/dimensions (a reference informs style, it doesn't redesign the layout). */
export function applyReferenceAnalysis(spec: DesignSpecification, analysis: ReferenceAnalysis, referenceUrl?: string): DesignSpecification {
  const existingKeywords = spec.style?.keywords ?? [];
  return {
    ...spec,
    style: {
      keywords: [...new Set([...existingKeywords, ...analysis.keywords])],
      referenceImageUrl: referenceUrl ?? spec.style?.referenceImageUrl,
    },
    metadata: { ...spec.metadata, lastReferenceAnalysis: { referenceId: analysis.referenceId, capability: analysis.capability } },
  };
}
