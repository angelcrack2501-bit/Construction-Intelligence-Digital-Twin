import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { resolveMonth } from "@/lib/twin/resolve-month";
import { TimelineBar } from "@/components/TimelineBar";
import { SimulationForm } from "./SimulationForm";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function SimulationPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ month?: string }> }) {
  const { projectId } = await params;
  const { month: monthParam } = await searchParams;
  const project = await getProjectOrThrow(projectId);
  const month = resolveMonth(monthParam, project.currentMonth);
  const towers = await prisma.tower.findMany({ where: { projectId: project.id }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } });

  return (
    <div className="flex flex-1 flex-col">
      <TimelineBar month={month} />
      <SimulationForm towers={towers} month={month} />
    </div>
  );
}
