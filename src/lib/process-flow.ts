import {
  Prisma,
  ProcessStepStatus,
  ProcessStepType,
  RequestClass,
  TicketPriority,
  TicketTaskStatus,
} from "@prisma/client";

type PlannedProcessStep = {
  stepKey: string;
  stepLabel: string;
  stepType: ProcessStepType;
  assigneeId: string | null;
  dueAt: Date | null;
};

function saatEkle(tarih: Date, saat: number) {
  return new Date(tarih.getTime() + saat * 60 * 60 * 1000);
}

function getCalismaAdimiSuresi(params: {
  requestClass?: RequestClass | null;
  priority: TicketPriority;
  templateSlug?: string | null;
}) {
  const { requestClass, priority, templateSlug } = params;

  if (templateSlug === "izin-talebi") {
    return 24;
  }

  if (requestClass === RequestClass.INCIDENT) {
    if (priority === TicketPriority.URGENT) return 2;
    if (priority === TicketPriority.HIGH) return 4;
    if (priority === TicketPriority.MEDIUM) return 8;
    return 16;
  }

  if (requestClass === RequestClass.TASK) {
    return priority === TicketPriority.URGENT ? 8 : 24;
  }

  return priority === TicketPriority.URGENT ? 4 : 16;
}

export function buildTicketProcessPlan(params: {
  approvalSteps: Array<{ role: string; approverId: string; label: string }>;
  targetAssigneeId: string | null;
  isLeaveRequest: boolean;
  priority: TicketPriority;
  requestClass?: RequestClass | null;
  templateSlug?: string | null;
  createdAt?: Date;
}) {
  const createdAt = params.createdAt ?? new Date();
  const plannedSteps: PlannedProcessStep[] = [];

  params.approvalSteps.forEach((step, index) => {
    plannedSteps.push({
      stepKey: `approval-${index + 1}`,
      stepLabel: step.label,
      stepType: ProcessStepType.APPROVAL,
      assigneeId: step.approverId,
      dueAt: saatEkle(createdAt, 24),
    });
  });

  if (params.targetAssigneeId) {
    plannedSteps.push({
      stepKey: params.isLeaveRequest ? "hr-processing" : "work-processing",
      stepLabel: params.isLeaveRequest ? "İK işlemi" : "İşlem",
      stepType: params.isLeaveRequest ? ProcessStepType.HR : ProcessStepType.WORK,
      assigneeId: params.targetAssigneeId,
      dueAt: saatEkle(
        createdAt,
        getCalismaAdimiSuresi({
          requestClass: params.requestClass,
          priority: params.priority,
          templateSlug: params.templateSlug,
        })
      ),
    });
  }

  return plannedSteps;
}

async function setCurrentStep(tx: Prisma.TransactionClient, ticketId: string, step: { stepKey: string; stepLabel: string; dueAt: Date | null } | null) {
  await tx.ticket.update({
    where: { id: ticketId },
    data: {
      currentStepKey: step?.stepKey ?? null,
      currentStepLabel: step?.stepLabel ?? null,
      currentTaskDueAt: step?.dueAt ?? null,
    },
  });
}

export async function initializeTicketProcess(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    steps: PlannedProcessStep[];
  }
) {
  if (params.steps.length === 0) {
    await setCurrentStep(tx, params.ticketId, null);
    return;
  }

  const now = new Date();
  const createdSteps: Array<{ id: string; stepKey: string; stepLabel: string; assigneeId: string | null; dueAt: Date | null }> = [];

  for (const [index, step] of params.steps.entries()) {
    const created = await tx.ticketProcessStep.create({
      data: {
        ticketId: params.ticketId,
        stepKey: step.stepKey,
        stepLabel: step.stepLabel,
        stepType: step.stepType,
        sortOrder: index + 1,
        assigneeId: step.assigneeId,
        dueAt: step.dueAt,
        status: index === 0 ? ProcessStepStatus.ACTIVE : ProcessStepStatus.PENDING,
        startedAt: index === 0 ? now : null,
      },
      select: {
        id: true,
        stepKey: true,
        stepLabel: true,
        assigneeId: true,
        dueAt: true,
      },
    });

    createdSteps.push(created);
  }

  const activeStep = createdSteps[0];

  await tx.ticketTask.create({
    data: {
      ticketId: params.ticketId,
      processStepId: activeStep.id,
      stepKey: activeStep.stepKey,
      stepLabel: activeStep.stepLabel,
      assigneeId: activeStep.assigneeId,
      dueAt: activeStep.dueAt,
      status: TicketTaskStatus.OPEN,
    },
  });

  await setCurrentStep(tx, params.ticketId, activeStep);
}

export async function completeActiveTicketStep(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    note?: string | null;
    cancel?: boolean;
  }
) {
  const activeStep = await tx.ticketProcessStep.findFirst({
    where: {
      ticketId: params.ticketId,
      status: ProcessStepStatus.ACTIVE,
    },
    orderBy: { sortOrder: "asc" },
  });

  if (!activeStep) {
    return null;
  }

  const completedAt = new Date();
  const nextStatus = params.cancel ? ProcessStepStatus.CANCELLED : ProcessStepStatus.COMPLETED;
  const nextTaskStatus = params.cancel ? TicketTaskStatus.CANCELLED : TicketTaskStatus.COMPLETED;

  await tx.ticketProcessStep.update({
    where: { id: activeStep.id },
    data: {
      status: nextStatus,
      completedAt,
      note: params.note ?? null,
    },
  });

  await tx.ticketTask.updateMany({
    where: {
      ticketId: params.ticketId,
      processStepId: activeStep.id,
      status: TicketTaskStatus.OPEN,
    },
    data: {
      status: nextTaskStatus,
      completedAt,
      resolutionNote: params.note ?? null,
    },
  });

  return activeStep;
}

export async function activateNextPendingTicketStep(tx: Prisma.TransactionClient, ticketId: string) {
  const nextStep = await tx.ticketProcessStep.findFirst({
    where: {
      ticketId,
      status: ProcessStepStatus.PENDING,
    },
    orderBy: { sortOrder: "asc" },
  });

  if (!nextStep) {
    await setCurrentStep(tx, ticketId, null);
    return null;
  }

  const startedAt = new Date();

  await tx.ticketProcessStep.update({
    where: { id: nextStep.id },
    data: {
      status: ProcessStepStatus.ACTIVE,
      startedAt,
    },
  });

  await tx.ticketTask.create({
    data: {
      ticketId,
      processStepId: nextStep.id,
      stepKey: nextStep.stepKey,
      stepLabel: nextStep.stepLabel,
      assigneeId: nextStep.assigneeId,
      dueAt: nextStep.dueAt,
      status: TicketTaskStatus.OPEN,
    },
  });

  await setCurrentStep(tx, ticketId, {
    stepKey: nextStep.stepKey,
    stepLabel: nextStep.stepLabel,
    dueAt: nextStep.dueAt,
  });

  return nextStep;
}

export async function cancelRemainingTicketSteps(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    note?: string | null;
  }
) {
  const now = new Date();

  await tx.ticketProcessStep.updateMany({
    where: {
      ticketId: params.ticketId,
      status: {
        in: [ProcessStepStatus.PENDING, ProcessStepStatus.ACTIVE],
      },
    },
    data: {
      status: ProcessStepStatus.CANCELLED,
      completedAt: now,
      note: params.note ?? null,
    },
  });

  await tx.ticketTask.updateMany({
    where: {
      ticketId: params.ticketId,
      status: TicketTaskStatus.OPEN,
    },
    data: {
      status: TicketTaskStatus.CANCELLED,
      completedAt: now,
      resolutionNote: params.note ?? null,
    },
  });

  await setCurrentStep(tx, params.ticketId, null);
}

export async function reopenTicketWorkStep(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    assigneeId: string | null;
    dueAt: Date | null;
    label?: string;
  }
) {
  const currentMax = await tx.ticketProcessStep.findFirst({
    where: { ticketId: params.ticketId },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });

  const step = await tx.ticketProcessStep.create({
    data: {
      ticketId: params.ticketId,
      stepKey: `work-reopen-${Date.now()}`,
      stepLabel: params.label ?? "Yeniden işlem",
      stepType: ProcessStepType.WORK,
      sortOrder: (currentMax?.sortOrder ?? 0) + 1,
      assigneeId: params.assigneeId,
      dueAt: params.dueAt,
      status: ProcessStepStatus.ACTIVE,
      startedAt: new Date(),
    },
  });

  await tx.ticketTask.create({
    data: {
      ticketId: params.ticketId,
      processStepId: step.id,
      stepKey: step.stepKey,
      stepLabel: step.stepLabel,
      assigneeId: params.assigneeId,
      dueAt: params.dueAt,
      status: TicketTaskStatus.OPEN,
    },
  });

  await setCurrentStep(tx, params.ticketId, {
    stepKey: step.stepKey,
    stepLabel: step.stepLabel,
    dueAt: params.dueAt,
  });

  return step;
}

export async function reassignActiveTicketWork(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    assigneeId: string | null;
  },
) {
  const activeStep = await tx.ticketProcessStep.findFirst({
    where: {
      ticketId: params.ticketId,
      status: ProcessStepStatus.ACTIVE,
    },
    orderBy: { sortOrder: "asc" },
  });

  if (!activeStep) {
    return null;
  }

  await tx.ticketProcessStep.update({
    where: { id: activeStep.id },
    data: {
      assigneeId: params.assigneeId,
    },
  });

  await tx.ticketTask.updateMany({
    where: {
      ticketId: params.ticketId,
      processStepId: activeStep.id,
      status: TicketTaskStatus.OPEN,
    },
    data: {
      assigneeId: params.assigneeId,
    },
  });

  return activeStep;
}
