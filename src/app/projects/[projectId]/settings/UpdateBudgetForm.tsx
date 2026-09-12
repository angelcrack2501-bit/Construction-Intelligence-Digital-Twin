"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateBudgetAction } from "../../actions";

export function UpdateBudgetForm({ projectId, currentBudgetDollars }: { projectId: string; currentBudgetDollars: number }) {
  const router = useRouter();
  const [value, setValue] = useState(String(currentBudgetDollars));
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return;
    setSaving(true);
    try {
      await updateBudgetAction(projectId, num);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-3">
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-500">Revise total budget (USD)</span>
        <input
          type="number"
          min={0}
          step="any"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
        />
      </label>
      <button type="submit" disabled={saving} className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50">
        {saving ? "Saving…" : "Update Budget"}
      </button>
    </form>
  );
}
