"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { processDocumentAction, validateDocumentAction, type ProcessedDocument } from "./actions";
import { SAMPLE_DOCUMENTS } from "./sample-documents";

const DOC_TYPE_LABEL: Record<string, string> = {
  ACTA: "Meeting Minutes (Acta)",
  ORDEN: "Purchase Order (Orden)",
  FACTURA: "Invoice (Factura)",
  INFORME: "Report (Informe)",
  ESPECIFICACION: "Specification",
  UNKNOWN: "Unrecognized",
};

export function DocumentUploader({ projectId }: { projectId: string }) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rawText, setRawText] = useState("");
  const [filename, setFilename] = useState("pasted-document.txt");
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<ProcessedDocument | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  function loadSample(sample: (typeof SAMPLE_DOCUMENTS)[number]) {
    setRawText(sample.text);
    setFilename(sample.filename);
    setResult(null);
    setSaved(false);
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.endsWith(".txt")) {
      alert("This deterministic extractor reads plain text (.txt) documents — no real OCR/PDF parsing is wired up in this PoC.");
      return;
    }
    setFilename(file.name);
    file.text().then((text) => {
      setRawText(text);
      setResult(null);
      setSaved(false);
    });
  }

  async function process() {
    if (!rawText.trim()) return;
    setProcessing(true);
    setSaved(false);
    try {
      const res = await processDocumentAction(projectId, rawText);
      setResult(res);
    } finally {
      setProcessing(false);
    }
  }

  async function validate() {
    if (!result) return;
    setSaving(true);
    try {
      await validateDocumentAction(projectId, {
        title: result.fields.tema ?? filename,
        filename,
        rawText,
        documentType: result.documentType === "UNKNOWN" ? "INFORME" : result.documentType,
        fieldsJson: JSON.stringify(result.fields),
        towerId: result.matchedTowerId,
      });
      setSaved(true);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-800">Upload a document</h2>
        <p className="mt-1 text-xs text-slate-500">
          Plain text (.txt) only — the extractor is a real deterministic parser, not OCR, so it reads structured text directly rather
          than simulating image recognition it doesn&apos;t have.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {SAMPLE_DOCUMENTS.map((s) => (
          <button key={s.filename} onClick={() => loadSample(s)} className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
            Load sample: {s.label}
          </button>
        ))}
        <button onClick={() => fileInputRef.current?.click()} className="rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50">
          Upload .txt file…
        </button>
        <input ref={fileInputRef} type="file" accept=".txt" className="hidden" onChange={handleFile} />
      </div>

      <textarea
        value={rawText}
        onChange={(e) => {
          setRawText(e.target.value);
          setResult(null);
          setSaved(false);
        }}
        rows={8}
        placeholder="Paste plain-text document content here, or load a sample above..."
        className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs focus:border-amber-500 focus:outline-none"
      />

      <button onClick={process} disabled={!rawText.trim() || processing} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-amber-400 disabled:opacity-50">
        {processing ? "Processing…" : "Process Document"}
      </button>

      {result && (
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <ol className="flex flex-wrap gap-2 text-xs">
            <Stage label="Text extracted" done />
            <Stage label={`Classified: ${DOC_TYPE_LABEL[result.documentType]}`} done={result.documentType !== "UNKNOWN"} />
            <Stage label="Fields structured" done />
            <Stage label={result.matchedTowerId ? `Associated: ${result.matchedTowerName}` : "No tower match"} done={!!result.matchedTowerId} />
            <Stage label={saved ? "Validated & saved" : "Awaiting validation"} done={saved} />
          </ol>

          <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs">
            {Object.entries(result.fields).map(([k, v]) => (
              <div key={k}>
                <div className="font-medium uppercase tracking-wide text-slate-400">{k}</div>
                <div className="text-slate-700">{v ?? "—"}</div>
              </div>
            ))}
          </div>

          {!saved ? (
            <button onClick={validate} disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
              {saving ? "Saving…" : "Validate & Save to Project"}
            </button>
          ) : (
            <p className="text-sm font-medium text-emerald-600">Saved — see it in the project documents list below.</p>
          )}
        </div>
      )}
    </div>
  );
}

function Stage({ label, done }: { label: string; done: boolean }) {
  return (
    <li className={`rounded-full px-2.5 py-1 font-medium ${done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-400"}`}>
      {done ? "✓ " : "○ "}
      {label}
    </li>
  );
}
