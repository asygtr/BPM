import {
  Prisma,
  ProcessNodeInstanceStatus,
  ProcessStepStatus,
  ProcessStepType,
  TaskBlockingState,
  TicketEventVisibility,
  TicketTaskStatus,
  WorkflowNodeType,
} from "@prisma/client";
import type { WorkflowGenerationPlan } from "@/lib/workflow-runtime/rule-engine";
import { syncDynamicTicketProjection } from "@/lib/workflow-runtime/shared";

export async function applyWorkflowGenerationPlan(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    processInstanceId: string;
    plan: WorkflowGenerationPlan;
    actorId?: string | null;
  },
) {
  if (params.plan.generatedTasks.length === 0) {
    await tx.ticketEvent.create({
      data: {
        ticketId: params.ticketId,
        actorId: params.actorId ?? null,
        type: "WORKFLOW_GENERATED",
        eventKey: "workflow.generated.empty",
        note: "Discovery tamamlandı, ek operasyon görevi üretilmedi.",
        visibility: TicketEventVisibility.INTERNAL,
        isSystem: true,
      },
    });

    await syncDynamicTicketProjection(tx, {
      ticketId: params.ticketId,
      processInstanceId: params.processInstanceId,
    });
    return;
  }

  const existingTaskMap = new Map<string, string>();
  const existingTasks = await tx.ticketTask.findMany({
    where: {
      ticketId: params.ticketId,
      processInstanceId: params.processInstanceId,
    },
    select: {
      id: true,
      stepKey: true,
    },
  });

  existingTasks.forEach((task) => existingTaskMap.set(task.stepKey, task.id));

  for (const generatedTask of params.plan.generatedTasks) {
    if (existingTaskMap.has(generatedTask.taskKey)) {
      continue;
    }

    const nodeInstance = await tx.processNodeInstance.create({
      data: {
        processInstanceId: params.processInstanceId,
        nodeKey: generatedTask.taskKey,
        nodeType: WorkflowNodeType.TASK,
        status:
          generatedTask.blockingState === TaskBlockingState.BLOCKED
            ? ProcessNodeInstanceStatus.PENDING
            : ProcessNodeInstanceStatus.ACTIVE,
        assigneeId: generatedTask.assigneeId,
        inputJson: generatedTask.taskDataJson,
        startedAt:
          generatedTask.blockingState === TaskBlockingState.BLOCKED
            ? null
            : new Date(),
      },
    });

    const processStep = await tx.ticketProcessStep.create({
      data: {
        ticketId: params.ticketId,
        processInstanceId: params.processInstanceId,
        processNodeInstanceId: nodeInstance.id,
        stepKey: generatedTask.taskKey,
        stepLabel: generatedTask.title,
        stepType: ProcessStepType.WORK,
        sortOrder: Date.now(),
        assigneeId: generatedTask.assigneeId,
        dueAt: generatedTask.dueAt,
        status:
          generatedTask.blockingState === TaskBlockingState.BLOCKED
            ? ProcessStepStatus.PENDING
            : ProcessStepStatus.ACTIVE,
        legacyMode: false,
        startedAt:
          generatedTask.blockingState === TaskBlockingState.BLOCKED
            ? null
            : new Date(),
      },
    });

    const ticketTask = await tx.ticketTask.create({
      data: {
        ticketId: params.ticketId,
        processStepId: processStep.id,
        processInstanceId: params.processInstanceId,
        processNodeInstanceId: nodeInstance.id,
        stepKey: generatedTask.taskKey,
        stepLabel: generatedTask.title,
        taskType: generatedTask.taskType,
        taskCategory: generatedTask.taskCategory,
        taskDataJson: generatedTask.taskDataJson,
        assigneeId: generatedTask.assigneeId,
        dueAt: generatedTask.dueAt,
        blockingState: generatedTask.blockingState,
        status: TicketTaskStatus.OPEN,
      },
    });

    existingTaskMap.set(generatedTask.taskKey, ticketTask.id);
  }

  for (const generatedTask of params.plan.generatedTasks) {
    const successorTaskId = existingTaskMap.get(generatedTask.taskKey);
    if (!successorTaskId) {
      continue;
    }

    for (const dependencyKey of generatedTask.dependencyTaskKeys) {
      const predecessorTaskId = existingTaskMap.get(dependencyKey);
      if (!predecessorTaskId || predecessorTaskId === successorTaskId) {
        continue;
      }

      await tx.taskDependency.upsert({
        where: {
          predecessorTaskId_successorTaskId: {
            predecessorTaskId,
            successorTaskId,
          },
        },
        update: {},
        create: {
          predecessorTaskId,
          successorTaskId,
        },
      });
    }
  }

  await tx.processInstance.update({
    where: { id: params.processInstanceId },
    data: {
      contextJson: params.plan.processContext,
    },
  });

  await tx.ticketEvent.create({
    data: {
      ticketId: params.ticketId,
      actorId: params.actorId ?? null,
      type: "WORKFLOW_GENERATED",
      eventKey: "workflow.generated.execution",
      note: `${params.plan.generatedTasks.length} operasyon görevi üretildi.`,
      payloadJson: params.plan.processContext,
      visibility: TicketEventVisibility.INTERNAL,
      isSystem: true,
    },
  });

  await syncDynamicTicketProjection(tx, {
    ticketId: params.ticketId,
    processInstanceId: params.processInstanceId,
  });
}
