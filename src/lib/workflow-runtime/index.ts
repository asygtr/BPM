import { Prisma } from "@prisma/client";
import { initializeDynamicTicketRuntime } from "@/lib/workflow-runtime/dynamic-runtime";
import { initializeLegacyTicketRuntime } from "@/lib/workflow-runtime/legacy-runtime";
import type { TicketRuntimeInitParams } from "@/lib/workflow-runtime/types";

function shouldUseDynamicRuntime(params: TicketRuntimeInitParams) {
  return Boolean(params.template.defaultWorkflowDefinitionId || params.template.discoveryRequired);
}

export async function initializeTicketWorkflowRuntime(
  tx: Prisma.TransactionClient,
  params: TicketRuntimeInitParams,
) {
  if (shouldUseDynamicRuntime(params)) {
    try {
      await initializeDynamicTicketRuntime(tx, params);
      return;
    } catch (error) {
      console.error("Dynamic workflow runtime initialization failed, falling back to legacy flow.", {
        ticketId: params.ticketId,
        templateId: params.template.id,
        error,
      });
    }
  }

  await initializeLegacyTicketRuntime(tx, params);
}
