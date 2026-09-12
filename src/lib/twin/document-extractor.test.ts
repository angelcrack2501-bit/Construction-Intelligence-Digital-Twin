import { describe, expect, it } from "vitest";
import { classifyDocument, extractFields, extractDocument, extractTowerNumber } from "./document-extractor";

const ACTA = `ACTA DE COMITE DE OBRA
Fecha: 2026-03-18
Torre: Torre 3 - Meridian
Tema: Retraso en entrega de refuerzo
Responsable: Direccion de Obra
Estado: Abierto`;

const ORDEN = `ORDEN DE COMPRA
Fecha: 2026-05-02
Proveedor: SteelSource Inc
Torre: Torre 3 - Meridian
Cantidad: 40 ton
Monto: USD 3560000`;

describe("classifyDocument", () => {
  it("recognizes each document type by its known signature phrase", () => {
    expect(classifyDocument(ACTA).type).toBe("ACTA");
    expect(classifyDocument(ORDEN).type).toBe("ORDEN");
    expect(classifyDocument("FACTURA\nMonto: 100").type).toBe("FACTURA");
    expect(classifyDocument("INFORME MENSUAL DE AVANCE").type).toBe("INFORME");
    expect(classifyDocument("ESPECIFICACION TECNICA").type).toBe("ESPECIFICACION");
  });

  it("honestly reports UNKNOWN with zero confidence for unrecognized text", () => {
    const result = classifyDocument("Just some random unrelated text with no signature.");
    expect(result.type).toBe("UNKNOWN");
    expect(result.confidence).toBe(0);
  });
});

describe("extractFields", () => {
  it("pulls labeled fields out by regex, not by guessing", () => {
    const fields = extractFields(ACTA);
    expect(fields.fecha).toBe("2026-03-18");
    expect(fields.torre).toBe("Torre 3 - Meridian");
    expect(fields.tema).toBe("Retraso en entrega de refuerzo");
    expect(fields.estado).toBe("Abierto");
    expect(fields.proveedor).toBeNull(); // ACTA sample has no Proveedor field
  });

  it("returns null for fields that are not present, never a fabricated value", () => {
    const fields = extractFields("ORDEN DE COMPRA\nFecha: 2026-01-01");
    expect(fields.proveedor).toBeNull();
    expect(fields.monto).toBeNull();
    expect(fields.torre).toBeNull();
  });
});

describe("extractDocument", () => {
  it("combines classification and field extraction", () => {
    const result = extractDocument(ORDEN);
    expect(result.documentType).toBe("ORDEN");
    expect(result.fields.proveedor).toBe("SteelSource Inc");
    expect(result.fields.cantidad).toBe("40 ton");
  });
});

describe("extractTowerNumber", () => {
  it("extracts a tower number from English or Spanish phrasing", () => {
    expect(extractTowerNumber("Torre 3 - Meridian")).toBe(3);
    expect(extractTowerNumber("Tower 4 - Horizon")).toBe(4);
    expect(extractTowerNumber("What happens if Tower 3 is delayed 15 days?")).toBe(3);
  });

  it("returns null when there is no tower reference", () => {
    expect(extractTowerNumber("No tower mentioned here")).toBeNull();
    expect(extractTowerNumber(null)).toBeNull();
  });
});
