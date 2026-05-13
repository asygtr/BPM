import { Prisma, RequestClass, TicketPriority } from "@prisma/client";

export type TicketRuntimeInitParams = {
  ticketId: string;
  createdAt: Date;
  priority: TicketPriority;
  requestClass?: RequestClass | null;
  templateSlug?: string | null;
  isLeaveRequest: boolean;
  targetAssigneeId: string | null;
  approvalSteps: Array<{
    role: string;
    approverId: string;
    label: string;
  }>;
  template: {
    id: number;
    slug: string;
    title: string;
    requestClass: RequestClass;
    requiresApproval: boolean;
    defaultWorkflowDefinitionId?: string | null;
    discoveryRequired?: boolean;
    intakeSchemaJson?: Prisma.JsonValue | null;
  };
};

export type TicketRuntimeInitializer = (
  tx: Prisma.TransactionClient,
  params: TicketRuntimeInitParams,
) => Promise<void>;
