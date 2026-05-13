import { Prisma, TaskBlockingState, WorkflowRuleActionType, WorkflowRuleStage } from "@prisma/client";
import { addHours } from "@/lib/workflow-runtime/shared";
import { evaluateConditionExpression } from "@/lib/workflow-runtime/condition-evaluator";

type DecisionContext = {
  ticketId: string;
  processInstanceId: string;
  now: Date;
  answers: Record<string, Record<string, boolean | number | string | Prisma.JsonValue | null>>;
};

export type GeneratedTaskPlan = {
  taskKey: string;
  title: string;
  assigneeId: string | null;
  dueAt: Date | null;
  taskType: string;
  taskCategory: string;
  taskDataJson: Prisma.InputJsonValue | typeof Prisma.JsonNull;
  dependencyTaskKeys: string[];
  blockingState: TaskBlockingState;
};

export type WorkflowGenerationPlan = {
  generatedTasks: GeneratedTaskPlan[];
  processContext: Prisma.InputJsonValue | typeof Prisma.JsonNull;
  matchedRules: Array<{
    ruleId: string;
    ruleKey: string;
  }>;
};

type CreateTaskActionPayload = {
  taskKey?: string;
  title?: string;
  assigneeId?: string | null;
  dueHours?: number;
  taskType?: string;
  taskCategory?: string;
  dependencyTaskKeys?: string[];
  data?: Prisma.JsonValue | null;
};

function toActionPayload(value: Prisma.JsonValue | null | undefined): CreateTaskActionPayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return value as unknown as CreateTaskActionPayload;
}

function toInputJson(value: Prisma.JsonValue | null | undefined) {
  if (value === null || typeof value === "undefined") {
    return Prisma.JsonNull;
  }

  return value as Prisma.InputJsonValue;
}

export async function evaluateWorkflowRules(
  tx: Prisma.TransactionClient,
  params: {
    processInstanceId: string;
    stage?: WorkflowRuleStage;
  },
): Promise<WorkflowGenerationPlan> {
  const stage = params.stage ?? WorkflowRuleStage.DISCOVERY_TO_EXECUTION;
  const processInstance = await tx.processInstance.findUnique({
    where: { id: params.processInstanceId },
    include: {
      workflowVersion: {
        include: {
          rules: {
            where: {
              stage,
              isActive: true,
            },
            orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
          },
        },
      },
      assessments: {
        include: {
          answers: true,
        },
      },
    },
  });

  if (!processInstance?.workflowVersion) {
    return {
      generatedTasks: [],
      processContext: Prisma.JsonNull,
      matchedRules: [],
    };
  }

  const answers = processInstance.assessments.reduce<DecisionContext["answers"]>((acc, assessment) => {
    acc[assessment.assessmentKey] = assessment.answers.reduce<Record<string, boolean | number | string | Prisma.JsonValue | null>>((answerAcc, answer) => {
      let value: boolean | number | string | Prisma.JsonValue | null = null;
      if (answer.answerType === "BOOLEAN") value = answer.valueBoolean;
      else if (answer.answerType === "NUMBER") value = answer.valueNumber ? Number(answer.valueNumber) : null;
      else if (answer.answerType === "TEXT" || answer.answerType === "ENUM") value = answer.valueText;
      else value = answer.valueJson;
      answerAcc[answer.questionKey] = value;
      return answerAcc;
    }, {});

    return acc;
  }, {});

  const context: DecisionContext = {
    ticketId: processInstance.ticketId,
    processInstanceId: processInstance.id,
    now: new Date(),
    answers,
  };

  const generatedTasks: GeneratedTaskPlan[] = [];
  const matchedRules: WorkflowGenerationPlan["matchedRules"] = [];

  for (const rule of processInstance.workflowVersion.rules) {
    if (
      !evaluateConditionExpression(
        rule.conditionExpr,
        context.answers as unknown as Record<string, unknown>,
        { prefixes: ["answers."] },
      )
    ) {
      continue;
    }

    matchedRules.push({
      ruleId: rule.id,
      ruleKey: rule.ruleKey,
    });

    if (rule.actionType !== WorkflowRuleActionType.CREATE_TASK) {
      continue;
    }

    const payload = toActionPayload(rule.actionPayloadJson);
    const dueAt = addHours(context.now, payload.dueHours);
    const dependencyTaskKeys = payload.dependencyTaskKeys ?? [];
    generatedTasks.push({
      taskKey: payload.taskKey ?? rule.ruleKey,
      title: payload.title ?? rule.name,
      assigneeId: payload.assigneeId ?? null,
      dueAt,
      taskType: payload.taskType ?? "generated_task",
      taskCategory: payload.taskCategory ?? "execution",
      taskDataJson: toInputJson(payload.data ?? rule.actionPayloadJson),
      dependencyTaskKeys,
      blockingState: dependencyTaskKeys.length > 0 ? TaskBlockingState.BLOCKED : TaskBlockingState.READY,
    });
  }

  return {
    generatedTasks,
    processContext: toInputJson({
      answers: context.answers,
      matchedRuleKeys: matchedRules.map((rule) => rule.ruleKey),
      generatedTaskKeys: generatedTasks.map((task) => task.taskKey),
    }),
    matchedRules,
  };
}
