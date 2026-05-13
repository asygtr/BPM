import {
  Prisma,
  ProcessNodeInstanceStatus,
  ProcessStepStatus,
  TaskBlockingState,
  TicketTaskStatus,
} from "@prisma/client";

export async function releaseDependentTasksForProcessStep(
  tx: Prisma.TransactionClient,
  params: {
    processStepId: string;
  },
) {
  const completedTask = await tx.ticketTask.findFirst({
    where: {
      processStepId: params.processStepId,
    },
    select: {
      id: true,
    },
  });

  if (!completedTask) {
    return;
  }

  const dependencies = await tx.taskDependency.findMany({
    where: {
      predecessorTaskId: completedTask.id,
    },
    include: {
      successorTask: {
        include: {
          predecessorDependencies: {
            include: {
              predecessorTask: {
                select: {
                  status: true,
                },
              },
            },
          },
          processStep: {
            select: {
              id: true,
            },
          },
          processNodeInstance: {
            select: {
              id: true,
            },
          },
        },
      },
    },
  });

  for (const dependency of dependencies) {
    const allPredecessorsCompleted = dependency.successorTask.predecessorDependencies.every(
      (item) => item.predecessorTask.status === TicketTaskStatus.COMPLETED,
    );

    if (!allPredecessorsCompleted) {
      continue;
    }

    const now = new Date();

    await tx.ticketTask.update({
      where: { id: dependency.successorTaskId },
      data: {
        blockingState: TaskBlockingState.READY,
      },
    });

    if (dependency.successorTask.processStep?.id) {
      await tx.ticketProcessStep.update({
        where: { id: dependency.successorTask.processStep.id },
        data: {
          status: ProcessStepStatus.ACTIVE,
          startedAt: now,
        },
      });
    }

    if (dependency.successorTask.processNodeInstance?.id) {
      await tx.processNodeInstance.update({
        where: { id: dependency.successorTask.processNodeInstance.id },
        data: {
          status: ProcessNodeInstanceStatus.ACTIVE,
          startedAt: now,
        },
      });
    }
  }
}
