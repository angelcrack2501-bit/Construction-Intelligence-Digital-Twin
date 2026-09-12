/**
 * Deterministic, local document extraction — no external OCR/ML service.
 *
 * The brief explicitly allows this: "if no external OCR model is
 * configured, use a local/deterministic mechanism to demonstrate the real
 * flow without faking a nonexistent integration." This module is that
 * mechanism: it classifies a plain-text document by keyword signature, then
 * pulls labeled fields ("Torre:", "Monto:", ...) out with regex. It is a
 * real, working parser — just a simple one, not a claim of OCR/NLP that
 * isn't there. Documents must be plain text (.txt) for exactly this reason.
 */
import type { DocumentType } from "./types";

export interface ExtractedDocumentFields {
  fecha: string | null;
  torre: string | null;
  proveedor: string | null;
  monto: string | null;
  cantidad: string | null;
  tema: string | null;
  responsable: string | null;
  estado: string | null;
}

export interface ExtractionResult {
  documentType: DocumentType | "UNKNOWN";
  classificationConfidence: number;
  fields: ExtractedDocumentFields;
}

const TYPE_SIGNATURES: [RegExp, DocumentType][] = [
  [/acta de comit/i, "ACTA"],
  [/orden de compra/i, "ORDEN"],
  [/^\s*factura/im, "FACTURA"],
  [/informe mensual/i, "INFORME"],
  [/especificacion t[eé]cnica/i, "ESPECIFICACION"],
];

export function classifyDocument(rawText: string): { type: DocumentType | "UNKNOWN"; confidence: number } {
  for (const [pattern, type] of TYPE_SIGNATURES) {
    if (pattern.test(rawText)) return { type, confidence: 0.95 };
  }
  return { type: "UNKNOWN", confidence: 0 };
}

function getLabeledField(rawText: string, label: string): string | null {
  const match = rawText.match(new RegExp(`${label}\\s*:\\s*(.+)`, "i"));
  return match ? match[1].trim() : null;
}

export function extractFields(rawText: string): ExtractedDocumentFields {
  return {
    fecha: getLabeledField(rawText, "Fecha"),
    torre: getLabeledField(rawText, "Torre"),
    proveedor: getLabeledField(rawText, "Proveedor"),
    monto: getLabeledField(rawText, "Monto"),
    cantidad: getLabeledField(rawText, "Cantidad"),
    tema: getLabeledField(rawText, "Tema") ?? getLabeledField(rawText, "Concepto") ?? getLabeledField(rawText, "Elemento"),
    responsable: getLabeledField(rawText, "Responsable"),
    estado: getLabeledField(rawText, "Estado"),
  };
}

export function extractDocument(rawText: string): ExtractionResult {
  const { type, confidence } = classifyDocument(rawText);
  return { documentType: type, classificationConfidence: confidence, fields: extractFields(rawText) };
}

/** Pulls a tower number out of free text like "Torre 3 - Meridian" or "Tower 3". */
export function extractTowerNumber(text: string | null): number | null {
  if (!text) return null;
  const match = text.match(/torre\s*(\d+)|tower\s*(\d+)/i);
  if (!match) return null;
  return Number(match[1] ?? match[2]);
}
