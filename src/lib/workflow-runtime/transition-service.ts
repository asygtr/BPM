import {
  AssessmentStatus,
  AssessmentType,
  Prisma,
  ProcessNodeInstanceStatus,
  ProcessStepStatus,
  ProcessStepType,
  TaskBlockingState,
  TicketTaskStatus,
  WorkflowNodeType,
} from "@prisma/client";
import { addHours, syncDynamicTicketProjection, toNullableJsonInput } from "@/lib/workflow-runtime/shared";
import { evaluateConditionExpression } from "@/lib/workflow-runtime/condition-evaluator";

type WorkflowNodeConfig = {
  assigneeId?: string;
  assigneeSource?: "targetAssignee" | "firstApprover";
  dueHours?: number;
  assessmentKey?: string;
  assessmentTitle?: string;
  assessmentType?: "DISCOVERY" | "TECHNICAL_REVIEW" | "SITE_SURVEY";
  ownerUnitId?: string;
  ownerUserId?: string;
  taskType?: string;
  taskCategory?: string;
};

function getNodeConfig(value: Prisma.JsonValue | null | undefined): WorkflowNodeConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return value as unknown as WorkflowNodeConfig;
}

function mapNodeTypeToProcessStepType(nodeType: WorkflowNodeType) {
  if (nodeType === WorkflowNodeType.APPROVAL) {
    return ProcessStepType.APPROVAL;
  }

  return ProcessStepType.WORK;
}

function resolveAssigneeId(config: WorkflowNodeConfig, context: Record<string, unknown>) {
  if (config.assigneeId) {
    return config.assigneeId;
  }

  if (config.assigneeSource === "targetAssignee") {
    return typeof context.targetAssigneeId === "string" ? context.targetAssigneeId : null;
  }

  if (config.assigneeSource === "firstApprover") {
    return typeof context.firstApproverId === "string" ? context.firstApproverId : null;
  }

  if (typeof context.targetAssigneeId === "string") {
    return context.targetAssigneeId;
  }

  return null;
}

async function canActivateNodeInstance(
  tx: Prisma.TransactionClient,
  params: {
    processInstanceId: string;
    workflowNodeId: string;
    nodeType: WorkflowNodeType;
  },
) {
  const incomingTransitions = await tx.workflowTransition.findMany({
    where: {
      toNodeId: params.workflowNodeId,
    },
    select: {
      transitionType: true,
      fromNodeId: true,
    },
  });

  if (incomingTransitions.length <= 1) {
    return true;
  }

  const requiresAllPredecessors =
    params.nodeType === WorkflowNodeType.JOIN_GATEWAY ||
    incomingTransitions.some((transition) => transition.transitionType === "PARALLEL_JOIN");

  if (!requiresAllPredecessors) {
    return true;
  }

  const predecessorInstances = await tx.processNodeInstance.findMany({
    where: {
      processInstanceId: params.processInstanceId,
      workflowNodeId: {
        in: incomingTransitions.map((transition) => transition.fromNodeId),
      },
    },
    select: {
      workflowNodeId: true,
      status: true,
    },
  });

  const predecessorStatusMap = new Map(
    predecessorInstances.map((instance) => [instance.workflowNodeId, instance.status]),
  );

  return incomingTransitions.every((transition) => {
    const status = predecessorStatusMap.get(transition.fromNodeId);
    return (
      status === ProcessNodeInstanceStatus.COMPLETED ||
      status === ProcessNodeInstanceStatus.SKIPPED
    );
  });
}

async function materializeNodeProjection(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    processInstanceId: string;
    nodeInstanceId: string;
    nodeKey: string;
    nodeName: string;
    nodeType: WorkflowNodeType;
    nodeConfigJson: Prisma.JsonValue | null;
    startedAt: Date;
    context: Record<string, unknown>;
  },
) {
  const config = getNodeConfig(params.nodeConfigJson);
  const assigneeId = resolveAssigneeId(config, params.context);
  const dueAt = addHours(params.startedAt, config.dueHours);

  if (params.nodeType === WorkflowNodeType.ASSESSMENT) {
    const existingAssessment = await tx.assessment.findFirst({
      where: {
        ticketId: params.ticketId,
        processInstanceId: params.processInstanceId,
        assessmentKey: config.assessmentKey ?? params.nodeKey,
      },
      select: {
        id: true,
      },
    });

    if (!existingAssessment) {
      await tx.assessment.create({
        data: {
          ticketId: params.ticketId,
          processInstanceId: params.processInstanceId,
          assessmentKey: config.assessmentKey ?? params.nodeKey,
          title: config.assessmentTitle ?? params.nodeName,
          assessmentType: (config.assessmentType as AssessmentType | undefined) ?? AssessmentType.DISCOVERY,
          status: AssessmentStatus.IN_PROGRESS,
          ownerUnitId: config.ownerUnitId ?? null,
          ownerUserId: config.ownerUserId ?? assigneeId ?? null,
          configJson: toNullableJsonInput(params.nodeConfigJson),
          startedAt: params.startedAt,
        },
      });
    }
  }

  if (
    params.nodeType !== WorkflowNodeType.ASSESSMENT &&
    params.nodeType !== WorkflowNodeType.APPROVAL &&
    params.nodeType !== WorkflowNodeType.TASK
  ) {
    return;
  }

  const existingStep = await tx.ticketProcessStep.findFirst({
    where: {
      ticketId: params.ticketId,
      processNodeInstanceId: params.nodeInstanceId,
    },
    select: {
      id: true,
    },
  });

  if (existingStep) {
    await tx.ticketProcessStep.update({
      where: { id: existingStep.id },
      data: {
        status: ProcessStepStatus.ACTIVE,
        assigneeId,
        dueAt,
        startedAt: params.startedAt,
      },
    });

    await tx.ticketTask.updateMany({
      where: {
        ticketId: params.ticketId,
        processNodeInstanceId: params.nodeInstanceId,
        status: TicketTaskStatus.OPEN,
      },
      data: {
        assigneeId,
        dueAt,
        blockingState: TaskBlockingState.READY,
      },
    });
    return;
  }

  const currentMaxSort = await tx.ticketProcessStep.findFirst({
    where: {
      ticketId: params.ticketId,
      processInstanceId: params.processInstanceId,
    },
    orderBy: {
      sortOrder: "desc",
    },
    select: {
      sortOrder: true,
    },
  });

  const processStep = await tx.ticketProcessStep.create({
    data: {
      ticketId: params.ticketId,
      processInstanceId: params.processInstanceId,
      processNodeInstanceId: params.nodeInstanceId,
      stepKey: params.nodeKey,
      stepLabel: params.nodeName,
      stepType: mapNodeTypeToProcessStepType(params.nodeType),
      sortOrder: (currentMaxSort?.sortOrder ?? 0) + 1,
      assigneeId,
      dueAt,
      status: ProcessStepStatus.ACTIVE,
      legacyMode: false,
      startedAt: params.startedAt,
    },
  });

  await tx.ticketTask.create({
    data: {
      ticketId: params.ticketId,
      processStepId: processStep.id,
      processInstanceId: params.processInstanceId,
      processNodeInstanceId: params.nodeInstanceId,
      stepKey: params.nodeKey,
      stepLabel: params.nodeName,
      taskType: config.taskType ?? params.nodeType,
      taskCategory: config.taskCategory ?? (params.nodeType === WorkflowNodeType.ASSESSMENT ? "assessment" : "execution"),
      taskDataJson: toNullableJsonInput(params.nodeConfigJson),
      assigneeId,
      dueAt,
      blockingState: TaskBlockingState.READY,
      status: TicketTaskStatus.OPEN,
    },
  });
}

async function activateNodeInstance(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    processInstanceId: string;
    nodeInstanceId: string;
    visited: Set<string>;
  },
) {
  if (params.visited.has(params.nodeInstanceId)) {
    return;
  }
  params.visited.add(params.nodeInstanceId);

  const nodeInstance = await tx.processNodeInstance.findUnique({
    where: { id: params.nodeInstanceId },
    include: {
      workflowNode: true,
      processInstance: {
        select: {
          contextJson: true,
        },
      },
    },
  });

  if (!nodeInstance || !nodeInstance.workflowNode) {
    return;
  }

  if (
    nodeInstance.status === ProcessNodeInstanceStatus.ACTIVE ||
    nodeInstance.status === ProcessNodeInstanceStatus.COMPLETED ||
    nodeInstance.status === ProcessNodeInstanceStatus.SKIPPED
  ) {
    return;
  }

  const canActivate = await canActivateNodeInstance(tx, {
    processInstanceId: params.processInstanceId,
    workflowNodeId: nodeInstance.workflowNodeId ?? nodeInstance.workflowNode.id,
    nodeType: nodeInstance.nodeType,
  });

  if (!canActivate) {
    return;
  }

  const context =
    nodeInstance.processInstance.contextJson &&
    typeof nodeInstance.processInstance.contextJson === "object" &&
    !Array.isArray(nodeInstance.processInstance.contextJson)
      ? (nodeInstance.processInstance.contextJson as Record<string, unknown>)
      : {};

  const startedAt = new Date();
  await tx.processNodeInstance.update({
    where: { id: params.nodeInstanceId },
    data: {
      status: ProcessNodeInstanceStatus.ACTIVE,
      assigneeId: resolveAssigneeId(getNodeConfig(nodeInstance.workflowNode.configJson), context),
      startedAt,
    },
  });

  if (
    nodeInstance.nodeType === WorkflowNodeType.ASSESSMENT ||
    nodeInstance.nodeType === WorkflowNodeType.APPROVAL ||
    nodeInstance.nodeType === WorkflowNodeType.TASK
  ) {
    await materializeNodeProjection(tx, {
      ticketId: params.ticketId,
      processInstanceId: params.processInstanceId,
      nodeInstanceId: params.nodeInstanceId,
      nodeKey: nodeInstance.nodeKey,
      nodeName: nodeInstance.workflowNode.name,
      nodeType: nodeInstance.nodeType,
      nodeConfigJson: nodeInstance.workflowNode.configJson,
      startedAt,
      context,
    });
    return;
  }

  await tx.processNodeInstance.update({
    where: { id: params.nodeInstanceId },
    data: {
      status: ProcessNodeInstanceStatus.COMPLETED,
      completedAt: new Date(),
    },
  });

  await activateWorkflowTransitions(tx, {
    ticketId: params.ticketId,
    processInstanceId: params.processInstanceId,
    completedNodeInstanceId: params.nodeInstanceId,
    visited: params.visited,
  });
}

export async function activateWorkflowTransitions(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    processInstanceId: string;
    completedNodeInstanceId: string;
    visited?: Set<string>;
  },
) {
  const completedNode = await tx.processNodeInstance.findUnique({
    where: { id: params.completedNodeInstanceId },
    include: {
      processInstance: {
        select: {
          workflowVersionId: true,
          contextJson: true,
        },
      },
      workflowNode: true,
    },
  });

  if (!completedNode?.workflowNode || !completedNode.processInstance.workflowVersionId) {
    await syncDynamicTicketProjection(tx, {
      ticketId: params.ticketId,
      processInstanceId: params.processInstanceId,
    });
    return;
  }

  const context =
    completedNode.processInstance.contextJson &&
    typeof completedNode.processInstance.contextJson === "object" &&
    !Array.isArray(completedNode.processInstance.contextJson)
      ? (completedNode.processInstance.contextJson as Record<string, unknown>)
      : {};

  const transitions = await tx.workflowTransition.findMany({
    where: {
      workflowVersionId: completedNode.processInstance.workflowVersionId,
      fromNodeId: completedNode.workflowNode.id,
    },
    include: {
      toNode: true,
    },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
  });

  const visited = params.visited ?? new Set<string>();

  for (const transition of transitions) {
    if (!evaluateConditionExpression(transition.conditionExpr, context, { prefixes: ["context."] })) {
      continue;
    }

    const targetNodeInstance = await tx.processNodeInstance.findFirst({
      where: {
        processInstanceId: params.processInstanceId,
        workflowNodeId: transition.toNodeId,
      },
      select: {
        id: true,
      },
    });

    if (!targetNodeInstance) {
      continue;
    }

    await activateNodeInstance(tx, {
      ticketId: params.ticketId,
      processInstanceId: params.processInstanceId,
      nodeInstanceId: targetNodeInstance.id,
      visited,
    });
  }

  await syncDynamicTicketProjection(tx, {
    ticketId: params.ticketId,
    processInstanceId: params.processInstanceId,
  });
}
