"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { TOTAL_MONTHS } from "@/lib/twin/types";

export function TimelineBar({ month, minMonth = 1 }: { month: number; minMonth?: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function goToMonth(m: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("month", String(m));
    router.push(`${pathname}?${params.toString()}`);
  }

  const months = Array.from({ length: TOTAL_MONTHS - minMonth + 1 }, (_, i) => i + minMonth);

  return (
    <div className="flex items-center gap-4 border-b border-slate-200 bg-white px-6 py-3">
      <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-400">Timeline</span>
      <div className="flex flex-1 items-center gap-1">
        {months.map((m) => (
          <button
            key={m}
            onClick={() => goToMonth(m)}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
              m === month ? "bg-amber-500 text-slate-900" : m < month ? "bg-slate-200 text-slate-500 hover:bg-slate-300" : "bg-slate-100 text-slate-400 hover:bg-slate-200"
            }`}
          >
            {m === 0 ? "Month 0 — Site" : `Month ${m}`}
          </button>
        ))}
      </div>
      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
        Viewing Month {month} of {TOTAL_MONTHS}
      </span>
    </div>
  );
}
