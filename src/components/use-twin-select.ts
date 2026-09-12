"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";

/** Shared by TwinScene and UnitInteriorScene — every 3D selection (tower/floor/element/mep/room) is a URL param, so every click is a real server round-trip for fresh data, not client-only state. */
export function useTwinSelect() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return (updates: Record<string, string | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === undefined) params.delete(k);
      else params.set(k, v);
    }
    router.push(`${pathname}?${params.toString()}`);
  };
}
