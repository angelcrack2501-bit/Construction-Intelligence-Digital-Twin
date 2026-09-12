import { prisma } from "../prisma";

const DEMO_PROJECT_NAME = "Meridian Towers";

/** Looks up the seeded demo project by name — used only by the seed script and the project hub's "which one is the default demo" note, never by project-scoped pages (those take a projectId from the URL). */
export async function getDemoProject() {
  const project = await prisma.project.findFirst({ where: { name: DEMO_PROJECT_NAME } });
  if (!project) {
    throw new Error(`Demo project "${DEMO_PROJECT_NAME}" not found. Run \`npm run db:seed\` to create it.`);
  }
  return project;
}

/** Every /projects/[projectId]/* page resolves its project through this — throws a real 404 via Next's notFound() semantics if the id is wrong or the project was archived. */
export async function getProjectOrThrow(projectId: string) {
  return prisma.project.findUniqueOrThrow({ where: { id: projectId } });
}
