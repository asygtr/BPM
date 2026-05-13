import {
  AssessmentStatus,
  Prisma,
  ProcessInstanceStatus,
  ProcessStepStatus,
  TaskBlockingState,
  TicketBusinessStatus,
  TicketTaskStatus,
} from "@prisma/client";

export function addHours(base: Date, hours?: number | null) {
  if (!hours || hours <= 0) {
    return null;
  }

  return new Date(base.getTime() + hours * 60 * 60 * 1000);
}

export function toNullableJsonInput(value: Prisma.JsonValue | null | undefined) {
  if (value === null || typeof value === "undefined") {
    return Prisma.JsonNull;
  }

  return value as Prisma.InputJsonValue;
}

export async function syncDynamicTicketProjection(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    processInstanceId: string;
  },
) {
  const [activeStep, openTask, pendingAssessmentCount, openTaskCount] = await Promise.all([
    tx.ticketProcessStep.findFirst({
      where: {
        ticketId: params.ticketId,
        processInstanceId: params.processInstanceId,
        status: ProcessStepStatus.ACTIVE,
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        stepKey: true,
        stepLabel: true,
        dueAt: true,
      },
    }),
    tx.ticketTask.findFirst({
      where: {
        ticketId: params.ticketId,
        processInstanceId: params.processInstanceId,
        status: TicketTaskStatus.OPEN,
        blockingState: {
          in: [TaskBlockingState.READY, TaskBlockingState.NONE],
        },
      },
      orderBy: [{ openedAt: "asc" }],
      select: {
        stepKey: true,
        stepLabel: true,
        dueAt: true,
      },
    }),
    tx.assessment.count({
      where: {
        ticketId: params.ticketId,
        processInstanceId: params.processInstanceId,
        status: {
          in: [AssessmentStatus.PENDING, AssessmentStatus.IN_PROGRESS],
        },
      },
    }),
    tx.ticketTask.count({
      where: {
        ticketId: params.ticketId,
        processInstanceId: params.processInstanceId,
        status: TicketTaskStatus.OPEN,
      },
    }),
  ]);

  const currentRef = activeStep ?? openTask;
  const businessStatus =
    pendingAssessmentCount > 0
      ? TicketBusinessStatus.IN_DISCOVERY
      : openTaskCount > 0
        ? TicketBusinessStatus.IN_EXECUTION
        : TicketBusinessStatus.COMPLETED;

  await tx.ticket.update({
    where: { id: params.ticketId },
    data: {
      businessStatus,
      currentStepKey: currentRef?.stepKey ?? null,
      currentStepLabel: currentRef?.stepLabel ?? null,
      currentTaskDueAt: currentRef?.dueAt ?? null,
    },
  });

  await tx.processInstance.update({
    where: { id: params.processInstanceId },
    data: {
      currentPhase:
        businessStatus === TicketBusinessStatus.IN_DISCOVERY
          ? "DISCOVERY"
          : businessStatus === TicketBusinessStatus.IN_EXECUTION
            ? "EXECUTION"
            : "COMPLETED",
      status:
        businessStatus === TicketBusinessStatus.COMPLETED
          ? ProcessInstanceStatus.COMPLETED
          : ProcessInstanceStatus.RUNNING,
      completedAt: businessStatus === TicketBusinessStatus.COMPLETED ? new Date() : null,
    },
  });
}
