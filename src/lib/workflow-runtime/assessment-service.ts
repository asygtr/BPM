import {
  AssessmentAnswerType,
  AssessmentStatus,
  Prisma,
  ProcessNodeInstanceStatus,
  ProcessStepStatus,
  TaskBlockingState,
  TicketEventVisibility,
  TicketTaskStatus,
} from "@prisma/client";
import { releaseDependentTasksForProcessStep } from "@/lib/workflow-runtime/dependency-service";
import { applyWorkflowGenerationPlan } from "@/lib/workflow-runtime/generation-service";
import { evaluateWorkflowRules } from "@/lib/workflow-runtime/rule-engine";
import { syncDynamicTicketProjection } from "@/lib/workflow-runtime/shared";
import { activateWorkflowTransitions } from "@/lib/workflow-runtime/transition-service";

type AssessmentAnswerInput = {
  questionKey: string;
  answerType: AssessmentAnswerType;
  valueBoolean?: boolean | null;
  valueText?: string | null;
  valueNumber?: number | null;
  valueJson?: Prisma.InputJsonValue | typeof Prisma.JsonNull | null;
};

function parseAssessmentValue(raw: string) {
  const trimmed = raw.trim();

  if (trimmed === "true") {
    return { answerType: AssessmentAnswerType.BOOLEAN, valueBoolean: true };
  }

  if (trimmed === "false") {
    return { answerType: AssessmentAnswerType.BOOLEAN, valueBoolean: false };
  }

  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return { answerType: AssessmentAnswerType.NUMBER, valueNumber: Number(trimmed) };
  }

  if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    try {
      return {
        answerType: AssessmentAnswerType.JSON,
        valueJson: JSON.parse(trimmed) as Prisma.InputJsonValue,
      };
    } catch {
      return {
        answerType: AssessmentAnswerType.TEXT,
        valueText: trimmed,
      };
    }
  }

  return {
    answerType: AssessmentAnswerType.TEXT,
    valueText: trimmed,
  };
}

export function extractAssessmentAnswers(formData: FormData): AssessmentAnswerInput[] {
  const answers: AssessmentAnswerInput[] = [];

  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("answer:") || typeof value !== "string") {
      continue;
    }

    const questionKey = key.replace("answer:", "").trim();
    if (!questionKey) {
      continue;
    }

    const parsed = parseAssessmentValue(value);
    answers.push({
      questionKey,
      ...parsed,
    });
  }

  return answers;
}

export async function submitAssessmentAnswers(
  tx: Prisma.TransactionClient,
  params: {
    assessmentId: string;
    actorId: string;
    answers: AssessmentAnswerInput[];
  },
) {
  const assessment = await tx.assessment.findUnique({
    where: { id: params.assessmentId },
    include: {
      ticket: {
        select: {
          id: true,
          activeProcessInstanceId: true,
        },
      },
      processInstance: true,
    },
  });

  if (!assessment || !assessment.processInstanceId) {
    throw new Error("Assessment process instance not found.");
  }

  for (const answer of params.answers) {
    await tx.assessmentAnswer.upsert({
      where: {
        assessmentId_questionKey: {
          assessmentId: assessment.id,
          questionKey: answer.questionKey,
        },
      },
      update: {
        answerType: answer.answerType,
        valueBoolean: answer.valueBoolean ?? null,
        valueText: answer.valueText ?? null,
        valueNumber:
          typeof answer.valueNumber === "number"
            ? new Prisma.Decimal(answer.valueNumber)
            : null,
        valueJson: answer.valueJson ?? Prisma.JsonNull,
        answeredById: params.actorId,
        answeredAt: new Date(),
      },
      create: {
        assessmentId: assessment.id,
        questionKey: answer.questionKey,
        answerType: answer.answerType,
        valueBoolean: answer.valueBoolean ?? null,
        valueText: answer.valueText ?? null,
        valueNumber:
          typeof answer.valueNumber === "number"
            ? new Prisma.Decimal(answer.valueNumber)
            : null,
        valueJson: answer.valueJson ?? Prisma.JsonNull,
        answeredById: params.actorId,
        answeredAt: new Date(),
      },
    });
  }

  await tx.assessment.update({
    where: { id: assessment.id },
    data: {
      status: AssessmentStatus.COMPLETED,
      ownerUserId: params.actorId,
      completedAt: new Date(),
    },
  });

  await tx.ticketEvent.create({
    data: {
      ticketId: assessment.ticketId,
      actorId: params.actorId,
      type: "ASSESSMENT_COMPLETED",
      eventKey: "assessment.completed",
      stepKey: assessment.assessmentKey,
      stepLabel: assessment.title,
      note: `${assessment.title} değerlendirmesi tamamlandı.`,
      visibility: TicketEventVisibility.INTERNAL,
      isSystem: false,
    },
  });

  const completedSteps = await tx.ticketProcessStep.findMany({
    where: {
      ticketId: assessment.ticketId,
      processInstanceId: assessment.processInstanceId,
      stepKey: assessment.assessmentKey,
      status: {
        in: [ProcessStepStatus.PENDING, ProcessStepStatus.ACTIVE],
      },
    },
    select: {
      id: true,
    },
  });

  await tx.ticketProcessStep.updateMany({
    where: {
      ticketId: assessment.ticketId,
      processInstanceId: assessment.processInstanceId,
      stepKey: assessment.assessmentKey,
      status: {
        in: [ProcessStepStatus.PENDING, ProcessStepStatus.ACTIVE],
      },
    },
    data: {
      status: ProcessStepStatus.COMPLETED,
      completedAt: new Date(),
      note: "Assessment tamamlandı.",
    },
  });

  for (const step of completedSteps) {
    await releaseDependentTasksForProcessStep(tx, {
      processStepId: step.id,
    });
  }

  await tx.ticketTask.updateMany({
    where: {
      ticketId: assessment.ticketId,
      processInstanceId: assessment.processInstanceId,
      stepKey: assessment.assessmentKey,
      status: TicketTaskStatus.OPEN,
    },
    data: {
      status: TicketTaskStatus.COMPLETED,
      completedAt: new Date(),
      resolutionNote: "Assessment tamamlandı.",
      blockingState: TaskBlockingState.NONE,
    },
  });

  await tx.processNodeInstance.updateMany({
    where: {
      processInstanceId: assessment.processInstanceId,
      nodeKey: assessment.assessmentKey,
      status: {
        in: [ProcessNodeInstanceStatus.PENDING, ProcessNodeInstanceStatus.ACTIVE],
      },
    },
    data: {
      status: ProcessNodeInstanceStatus.COMPLETED,
      completedAt: new Date(),
    },
  });

  const completedNodeInstances = await tx.processNodeInstance.findMany({
    where: {
      processInstanceId: assessment.processInstanceId,
      nodeKey: assessment.assessmentKey,
      status: ProcessNodeInstanceStatus.COMPLETED,
    },
    select: {
      id: true,
    },
  });

  for (const nodeInstance of completedNodeInstances) {
    await activateWorkflowTransitions(tx, {
      ticketId: assessment.ticketId,
      processInstanceId: assessment.processInstanceId,
      completedNodeInstanceId: nodeInstance.id,
    });
  }

  const remainingAssessments = await tx.assessment.count({
    where: {
      ticketId: assessment.ticketId,
      processInstanceId: assessment.processInstanceId,
      status: {
        in: [AssessmentStatus.PENDING, AssessmentStatus.IN_PROGRESS],
      },
    },
  });

  if (remainingAssessments === 0) {
    const plan = await evaluateWorkflowRules(tx, {
      processInstanceId: assessment.processInstanceId,
    });

    await applyWorkflowGenerationPlan(tx, {
      ticketId: assessment.ticketId,
      processInstanceId: assessment.processInstanceId,
      plan,
      actorId: params.actorId,
    });
    return;
  }

  await syncDynamicTicketProjection(tx, {
    ticketId: assessment.ticketId,
    processInstanceId: assessment.processInstanceId,
  });
}
