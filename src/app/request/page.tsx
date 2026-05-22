import { redirect } from "next/navigation";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { MotionPage, MotionSection } from "@/components/motion-system";
import { ApprovalRole, UserRole } from "@prisma/client";
import { NewTicketForm } from "@/components/tickets/new-ticket-form";
import { canCreateRequest } from "@/lib/permissions";
import { getUiConfigView } from "@/lib/app-settings";
import { PageShell, SectionCard } from "@/components/ui/page-shell";
import { getRequestDocumentWorkspaceData } from "@/lib/request-document-workspace";

export const dynamic = "force-dynamic";

export default async function RequestPage({
  searchParams,
}: {
  searchParams?: Promise<{ category?: string; tab?: string; document?: string }>;
}) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect("/api/auth/signin");
  }

  if (!canCreateRequest(currentUser.role)) {
    redirect("/");
  }

  const resolvedSearchParams = await searchParams;
  const data = await getRequestPageData(currentUser.id);
  const documentWorkspace = await getRequestDocumentWorkspaceData(currentUser.id);

  return (
    <MotionPage>
      <PageShell size="wide">
        <MotionSection>
          <SectionCard className="p-4 md:p-6">
            <NewTicketForm
              embedded
              currentUser={data.currentUser}
              requesterOptions={data.requesterOptions}
              issueGroups={data.issueGroups}
              departments={data.departments}
              requestCategories={data.requestCategories}
              serviceAreas={data.serviceAreas}
              initialRequestCategory={resolvedSearchParams?.category === "documents" ? "documents" : null}
              initialDocumentTab={
                resolvedSearchParams?.tab === "process" || resolvedSearchParams?.tab === "library"
                  ? resolvedSearchParams.tab
                  : "create"
              }
              initialDocumentId={resolvedSearchParams?.document ?? null}
              documentWorkspace={documentWorkspace}
            />
          </SectionCard>
        </MotionSection>
      </PageShell>
    </MotionPage>
  );
}

async function getRequestPageData(currentUserId: string) {
  const currentUser = await prisma.user.findUniqueOrThrow({
    where: { id: currentUserId },
  });

  const { issueGroups, departments, uiConfig } = await getCachedRequestCatalogData();

  return {
    currentUser: {
      id: currentUser.id,
      fullName: currentUser.fullName,
      email: currentUser.email,
      windowsUsername: currentUser.windowsUsername,
      role: currentUser.role,
    },
    requesterOptions: await getRequesterOptions(currentUser),
    issueGroups: issueGroups.map((group) => ({
      id: group.id,
      key: group.key,
      name: group.name,
      description: group.description,
      templates: group.templates.map((template) => ({
        id: template.id,
        slug: template.slug,
        title: template.title,
        description: template.description,
        requestCategoryKey: template.requestCategoryKey,
        serviceAreaKey: template.serviceAreaKey,
        intakeSchemaJson: template.intakeSchemaJson,
        requestClass: template.requestClass,
        requiresApproval: template.requiresApproval,
        approvalLevels: template.approvalLevels,
        approvalRoles: template.approvalSteps.map((step) => step.role as ApprovalRole),
      })),
    })),
    departments: departments.map((department) => ({
      id: department.id,
      name: department.name,
      managerId: department.managerId,
      managerName: department.manager?.fullName ?? null,
      members: department.members.map((member) => ({
        id: member.id,
        fullName: member.fullName,
        role: member.role,
      })),
    })),
    requestCategories: uiConfig.requestCategories.filter((item) => item.isActive),
    serviceAreas: uiConfig.serviceAreas.filter((item) => item.isActive),
  };
}

async function getRequesterOptions(currentUser: {
  id: string;
  role: UserRole;
  unitId: string | null;
}) {
  const where =
    currentUser.role === UserRole.DIRECTOR
      ? { isActive: true }
      : currentUser.role === UserRole.UNIT_MANAGER && currentUser.unitId
        ? {
            isActive: true,
            OR: [{ id: currentUser.id }, { unitId: currentUser.unitId }],
          }
        : currentUser.role === UserRole.MANAGER
          ? {
              isActive: true,
              OR: [{ id: currentUser.id }, { supervisorId: currentUser.id }],
            }
          : {
              isActive: true,
              id: currentUser.id,
            };

  const users = await prisma.user.findMany({
    where,
    select: {
      id: true,
      fullName: true,
      email: true,
      windowsUsername: true,
      role: true,
    },
    orderBy: [{ fullName: "asc" }],
  });

  return users;
}

const getCachedRequestCatalogData = unstable_cache(
  async () => {
    const [issueGroups, departments, uiConfig] = await Promise.all([
      prisma.issueGroup.findMany({
        include: {
          templates: {
            include: {
              approvalSteps: {
                orderBy: { sortOrder: "asc" },
              },
            },
            orderBy: { sortOrder: "asc" },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      }),
      prisma.unit.findMany({
        include: {
          manager: {
            select: {
              id: true,
              fullName: true,
            },
          },
          members: {
            where: { isActive: true },
            select: {
              id: true,
              fullName: true,
              role: true,
            },
            orderBy: { fullName: "asc" },
          },
        },
        orderBy: { name: "asc" },
      }),
      getUiConfigView(),
    ]);

    return { issueGroups, departments, uiConfig };
  },
  ["request-page-catalog-data"],
  { revalidate: 60 }
);
