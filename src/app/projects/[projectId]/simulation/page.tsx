import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { resolveMonth } from "@/lib/twin/resolve-month";
import { listScenariosForProject } from "@/lib/twin/scenario";
import { TimelineBar } from "@/components/TimelineBar";
import { SimulationForm } from "./SimulationForm";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function SimulationPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ month?: string }> }) {
  const { projectId } = await params;
  const { month: monthParam } = await searchParams;
  const project = await getProjectOrThrow(projectId);
  const month = resolveMonth(monthParam, project.currentMonth);
  const [towers, scenarios] = await Promise.all([
    prisma.tower.findMany({ where: { projectId: project.id }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    listScenariosForProject(project.id),
  ]);

  return (
    <div className="flex flex-1 flex-col">
      <TimelineBar month={month} />
      <SimulationForm projectId={project.id} towers={towers} month={month} initialScenarios={scenarios} />
    </div>
  );
}
