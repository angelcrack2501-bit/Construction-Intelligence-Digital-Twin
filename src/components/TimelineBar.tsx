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
      {/* overflow-x-auto contains any horizontal overflow to this strip alone
          — without it, the buttons' min-content width forced the *entire*
          content pane to scroll sideways whenever the sidebar left less room
          than 13 buttons need (the disclosed 768px overflow bug, but the
          same math bites at any width once the label text can't shrink).
          flex-auto (flex: 1 1 auto, not flex-1's 1 1 0%) still lets buttons
          stretch to fill evenly when there's room — preserving the original
          edge-to-edge desktop look — but its "auto" basis means shrinking is
          bounded by content size instead of racing to 0%, so once space runs
          out the row scrolls instead of squeezing "Month 0 — Site" into three
          wrapped lines. No breakpoint needed: it degrades to a horizontal
          scroller only when the buttons actually don't fit. */}
      <div className="flex flex-1 items-center gap-1 overflow-x-auto">
        {months.map((m) => (
          <button
            key={m}
            onClick={() => goToMonth(m)}
            className={`flex-auto whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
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
