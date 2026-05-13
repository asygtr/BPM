import {
  AssessmentStatus,
  AssessmentType,
  Prisma,
  ProcessInstanceStatus,
  ProcessNodeInstanceStatus,
  ProcessStepStatus,
  ProcessStepType,
  TaskBlockingState,
  TicketBusinessStatus,
  TicketRequestModel,
  TicketTaskStatus,
  WorkflowNodeType,
  WorkflowVersionStatus,
} from "@prisma/client";
import type { TicketRuntimeInitializer, TicketRuntimeInitParams } from "@/lib/workflow-runtime/types";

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

function addHours(base: Date, hours?: number | null) {
  if (!hours || hours <= 0) {
    return null;
  }

  return new Date(base.getTime() + hours * 60 * 60 * 1000);
}

function mapNodeTypeToProcessStepType(nodeType: WorkflowNodeType) {
  if (nodeType === WorkflowNodeType.APPROVAL) {
    return ProcessStepType.APPROVAL;
  }

  return ProcessStepType.WORK;
}

function getNodeConfig(value: Prisma.JsonValue | null | undefined): WorkflowNodeConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return value as unknown as WorkflowNodeConfig;
}

function toNullableJsonInput(value: Prisma.JsonValue | null | undefined) {
  if (value === null || typeof value === "undefined") {
    return Prisma.JsonNull;
  }

  return value as Prisma.InputJsonValue;
}

function resolveNodeAssigneeId(config: WorkflowNodeConfig, params: TicketRuntimeInitParams) {
  if (config.assigneeId) {
    return config.assigneeId;
  }

  if (config.assigneeSource === "targetAssignee") {
    return params.targetAssigneeId;
  }

  if (config.assigneeSource === "firstApprover") {
    return params.approvalSteps[0]?.approverId ?? null;
  }

  if (params.template.discoveryRequired && params.approvalSteps.length > 0) {
    return params.approvalSteps[0]?.approverId ?? null;
  }

  return params.targetAssigneeId;
}

function getInitialNodeKeys(params: {
  startNodeIds: Set<string>;
  transitions: Array<{
    fromNodeId: string;
    toNode: {
      id: string;
      nodeKey: string;
      nodeType: WorkflowNodeType;
      name: string;
      sortHint: number;
      configJson: Prisma.JsonValue | null;
    };
    transitionType: string;
    conditionExpr: string | null;
  }>;
}) {
  return params.transitions
    .filter((transition) => params.startNodeIds.has(transition.fromNodeId) && !transition.conditionExpr)
    .sort((left, right) => left.toNode.sortHint - right.toNode.sortHint)
    .map((transition) => transition.toNode.nodeKey);
}

export const initializeDynamicTicketRuntime: TicketRuntimeInitializer = async (tx, params) => {
  if (!params.template.defaultWorkflowDefinitionId) {
    throw new Error("Dynamic runtime requires a workflow definition.");
  }

  const workflowVersion = await tx.workflowVersion.findFirst({
    where: {
      workflowDefinitionId: params.template.defaultWorkflowDefinitionId,
      status: WorkflowVersionStatus.PUBLISHED,
    },
    include: {
      nodes: {
        orderBy: [{ sortHint: "asc" }, { createdAt: "asc" }],
      },
      transitions: {
        include: {
          toNode: true,
        },
        orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
      },
    },
    orderBy: [{ versionNo: "desc" }],
  });

  if (!workflowVersion) {
    throw new Error("Published workflow version not found.");
  }

  const processInstance = await tx.processInstance.create({
    data: {
      ticketId: params.ticketId,
      workflowVersionId: workflowVersion.id,
      status: ProcessInstanceStatus.RUNNING,
      currentPhase: params.template.discoveryRequired ? "DISCOVERY" : "EXECUTION",
      contextJson: {
        requestClass: params.requestClass,
        templateSlug: params.templateSlug,
        priority: params.priority,
        targetAssigneeId: params.targetAssigneeId,
        firstApproverId: params.approvalSteps[0]?.approverId ?? null,
      },
      startedAt: params.createdAt,
    },
  });

  const createdNodeInstances = new Map<string, string>();
  for (const node of workflowVersion.nodes) {
    const nodeInstance = await tx.processNodeInstance.create({
      data: {
        processInstanceId: processInstance.id,
        workflowNodeId: node.id,
        nodeKey: node.nodeKey,
        nodeType: node.nodeType,
        status: ProcessNodeInstanceStatus.PENDING,
      },
      select: {
        id: true,
        nodeKey: true,
      },
    });

    createdNodeInstances.set(node.nodeKey, nodeInstance.id);
  }

  const startNodeIds = new Set(
    workflowVersion.nodes
      .filter((node) => node.nodeType === WorkflowNodeType.START)
      .map((node) => node.id),
  );
  const initialNodeKeys = getInitialNodeKeys({
    startNodeIds,
    transitions: workflowVersion.transitions,
  });

  const projectedSteps: Array<{
    stepKey: string;
    stepLabel: string;
    assigneeId: string | null;
    dueAt: Date | null;
  }> = [];

  for (const node of workflowVersion.nodes) {
    const isInitial = initialNodeKeys.includes(node.nodeKey);
    if (!isInitial) {
      continue;
    }

    const config = getNodeConfig(node.configJson);
    const assigneeId = resolveNodeAssigneeId(config, params);
    const dueAt = addHours(params.createdAt, config.dueHours);
    const nodeInstanceId = createdNodeInstances.get(node.nodeKey);

    if (!nodeInstanceId) {
      continue;
    }

    await tx.processNodeInstance.update({
      where: { id: nodeInstanceId },
      data: {
        status: ProcessNodeInstanceStatus.ACTIVE,
        assigneeId,
        startedAt: params.createdAt,
      },
    });

    if (node.nodeType === WorkflowNodeType.ASSESSMENT) {
      await tx.assessment.create({
        data: {
          ticketId: params.ticketId,
          processInstanceId: processInstance.id,
          assessmentKey: config.assessmentKey ?? node.nodeKey,
          title: config.assessmentTitle ?? node.name,
          assessmentType: (config.assessmentType as AssessmentType | undefined) ?? AssessmentType.DISCOVERY,
          status: AssessmentStatus.IN_PROGRESS,
          ownerUnitId: config.ownerUnitId ?? null,
          ownerUserId: config.ownerUserId ?? assigneeId ?? null,
          configJson: toNullableJsonInput(node.configJson),
          startedAt: params.createdAt,
        },
      });
    }

    if (
      node.nodeType === WorkflowNodeType.ASSESSMENT ||
      node.nodeType === WorkflowNodeType.APPROVAL ||
      node.nodeType === WorkflowNodeType.TASK
    ) {
      projectedSteps.push({
        stepKey: node.nodeKey,
        stepLabel: node.name,
        assigneeId,
        dueAt,
      });

      const processStep = await tx.ticketProcessStep.create({
        data: {
          ticketId: params.ticketId,
          processInstanceId: processInstance.id,
          processNodeInstanceId: nodeInstanceId,
          stepKey: node.nodeKey,
          stepLabel: node.name,
          stepType: mapNodeTypeToProcessStepType(node.nodeType),
          sortOrder: projectedSteps.length,
          assigneeId,
          dueAt,
          status: ProcessStepStatus.ACTIVE,
          legacyMode: false,
          startedAt: params.createdAt,
        },
      });

      await tx.ticketTask.create({
        data: {
          ticketId: params.ticketId,
          processStepId: processStep.id,
          processInstanceId: processInstance.id,
          processNodeInstanceId: nodeInstanceId,
          stepKey: node.nodeKey,
          stepLabel: node.name,
          taskType: config.taskType ?? node.nodeType,
          taskCategory: config.taskCategory ?? (node.nodeType === WorkflowNodeType.ASSESSMENT ? "assessment" : "execution"),
          taskDataJson: toNullableJsonInput(node.configJson),
          assigneeId,
          dueAt,
          blockingState: TaskBlockingState.READY,
          status: TicketTaskStatus.OPEN,
        },
      });
    }
  }

  const firstProjectedStep = projectedSteps[0] ?? null;

  await tx.ticket.update({
    where: { id: params.ticketId },
    data: {
      requestModel: TicketRequestModel.DYNAMIC,
      businessStatus: params.template.discoveryRequired
        ? TicketBusinessStatus.IN_DISCOVERY
        : TicketBusinessStatus.IN_EXECUTION,
      activeProcessInstanceId: processInstance.id,
      currentStepKey: firstProjectedStep?.stepKey ?? null,
      currentStepLabel: firstProjectedStep?.stepLabel ?? null,
      currentTaskDueAt: firstProjectedStep?.dueAt ?? null,
    },
  });
};
