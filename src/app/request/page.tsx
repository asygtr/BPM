import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { MotionPage, MotionSection } from "@/components/motion-system";
import { ApprovalRole } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { NewTicketForm } from "@/components/tickets/new-ticket-form";
import { canCreateRequest } from "@/lib/permissions";
import { getUiConfigView } from "@/lib/app-settings";

export const dynamic = "force-dynamic";

export default async function RequestPage() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect("/api/auth/signin");
  }

  if (!canCreateRequest(currentUser.role)) {
    redirect("/");
  }

  const data = await getRequestPageData(currentUser.id);

  return (
    <MotionPage className="space-y-6">
      <MotionSection className="hero-panel p-5">
        <div className="space-y-2">
          <Badge className="w-fit border border-border bg-background text-muted-foreground">
            Yeni kayıt
          </Badge>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl">Yeni kayıt oluştur</h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
            Uygun kayıt grubunu seçin, gerekli bilgileri girin ve süreci başlatın.
          </p>
        </div>
      </MotionSection>

      <MotionSection className="surface-1 rounded-[var(--radius-xl)] border p-6">
        <NewTicketForm
          embedded
          currentUser={data.currentUser}
          issueGroups={data.issueGroups}
          departments={data.departments}
          requestCategories={data.requestCategories}
          serviceAreas={data.serviceAreas}
        />
      </MotionSection>
    </MotionPage>
  );
}

async function getRequestPageData(currentUserId: string) {
  const currentUser = await prisma.user.findUniqueOrThrow({
    where: { id: currentUserId },
  });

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

  return {
    currentUser: {
      id: currentUser.id,
      fullName: currentUser.fullName,
      email: currentUser.email,
      windowsUsername: currentUser.windowsUsername,
      role: currentUser.role,
    },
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
