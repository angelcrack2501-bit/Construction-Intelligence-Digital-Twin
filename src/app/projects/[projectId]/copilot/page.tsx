import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { resolveMonth } from "@/lib/twin/resolve-month";
import { TimelineBar } from "@/components/TimelineBar";
import { CopilotChat } from "./CopilotChat";

export const dynamic = "force-dynamic";

export default async function CopilotPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ month?: string }> }) {
  const { projectId } = await params;
  const { month: monthParam } = await searchParams;
  const project = await getProjectOrThrow(projectId);
  const month = resolveMonth(monthParam, project.currentMonth);

  return (
    <div className="flex flex-1 flex-col">
      <TimelineBar month={month} />
      <CopilotChat projectId={projectId} month={month} />
    </div>
  );
}
