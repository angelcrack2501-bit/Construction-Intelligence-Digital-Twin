import { notFound } from "next/navigation";
import { getWorldWorkspaceAction } from "../actions";
import { WorldStudioClient } from "./WorldStudioClient";

export const dynamic = "force-dynamic";

export default async function WorldStudioWorkspacePage({ params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;
  const data = await getWorldWorkspaceAction(worldId);
  if ("error" in data) notFound();

  // WorldStudioClient owns the full page background (dark industrial theme
  // for hydrogen-plant, light for everything else) — no wrapper div here,
  // so the "back" link inside it never shows a mismatched light strip above
  // a dark page.
  return <WorldStudioClient world={data.world} initialSnapshot={data.latestSnapshot} initialScenarios={data.scenarios} />;
}
