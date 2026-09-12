import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Sidebar } from "@/components/Sidebar";
import { prisma } from "@/lib/prisma";

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) notFound();

  return (
    <div className="flex h-full min-h-screen">
      <Suspense fallback={<div className="w-64 shrink-0 bg-[#0b1220]" />}>
        <Sidebar projectId={projectId} projectName={project.name} />
      </Suspense>
      <div className="flex flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}
