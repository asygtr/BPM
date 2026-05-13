import { Prisma, TicketBusinessStatus, TicketRequestModel } from "@prisma/client";
import { buildTicketProcessPlan, initializeTicketProcess } from "@/lib/process-flow";
import type { TicketRuntimeInitializer } from "@/lib/workflow-runtime/types";

export const initializeLegacyTicketRuntime: TicketRuntimeInitializer = async (tx, params) => {
  const processPlan = buildTicketProcessPlan({
    approvalSteps: params.approvalSteps,
    targetAssigneeId: params.targetAssigneeId,
    isLeaveRequest: params.isLeaveRequest,
    priority: params.priority,
    requestClass: params.requestClass,
    templateSlug: params.templateSlug,
    createdAt: params.createdAt,
  });

  await initializeTicketProcess(tx, {
    ticketId: params.ticketId,
    steps: processPlan,
  });

  await tx.ticket.update({
    where: { id: params.ticketId },
    data: {
      requestModel: TicketRequestModel.LEGACY,
      businessStatus: TicketBusinessStatus.OPEN,
    },
  });
};
