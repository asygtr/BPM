import type {
  AssessmentAnswerType,
  AssessmentStatus,
  RequestClass,
  TicketBusinessStatus,
  TicketPriority,
  TicketRequestModel,
  TicketStatus,
} from "@prisma/client";
import type { TicketTimelineEventInput } from "@/lib/ticket-timeline";
import type { TicketOperationOption } from "@/lib/ticket-operation-options";

export type QueueTicket = {
  id: string;
  ticketNo: string;
  title: string;
  description?: string | null;
  requester: string;
  device: string;
  issueGroup: string;
  issueTemplate: string;
  issueTemplateId?: number | null;
  issueTemplateRequestClass?: RequestClass | null;
  leaveStatusSummary?: string | null;
  hedefSure?: {
    hedefLabel: string;
    hedefTarihiLabel: string;
    durumLabel: string;
    durumTon: "normal" | "uyari" | "kritik" | "tamam";
    metricLabel?: string;
  } | null;
  serviceTargets?: Array<{
    hedefLabel: string;
    hedefTarihiLabel: string;
    durumLabel: string;
    durumTon: "normal" | "uyari" | "kritik" | "tamam";
    metricLabel: string;
  }>;
  approvalFlow?: {
    currentLabel: string;
    steps: {
      label: string;
      approverName: string;
      state: "tamamlandi" | "sirada" | "bekliyor";
    }[];
  } | null;
  priority: TicketPriority;
  status: TicketStatus;
  createdAt: string;
  recentActivity: {
    id: string;
    note: string;
    actorName: string;
    createdAt: string;
  }[];
  updates: {
    id: string;
    body: string;
    authorName: string;
    createdAt: string;
    isInternal: boolean;
    canManage?: boolean;
  }[];
  timeline?: TicketTimelineEventInput[];
  canOperate?: boolean;
  canApprove?: boolean;
  canClaim?: boolean;
  canRelease?: boolean;
  canAssign?: boolean;
  canDelegate?: boolean;
  ownershipCooldownActive?: boolean;
  ownershipCooldownMessage?: string | null;
  assignableMembers?: Array<{
    id: string;
    fullName: string;
  }>;
  availableUnits?: Array<{
    id: string;
    name: string;
  }>;
  targetUnitName?: string | null;
  targetUnitId?: string | null;
  parentTicketId?: string | null;
  operationOptions?: TicketOperationOption[];
  requestModel?: TicketRequestModel | null;
  businessStatus?: TicketBusinessStatus | null;
  intakeEntries?: Array<{
    key: string;
    label: string;
    value: string;
  }>;
  relatedDocument?: {
    id: string;
    documentNo: string;
    title: string;
    templateLabel: string;
  } | null;
  relatedDocuments?: Array<{
    id: string;
    documentNo: string;
    title: string;
    templateLabel: string;
    relationType?: string | null;
  }>;
  assessments?: Array<{
    id: string;
    assessmentKey: string;
    title: string;
    status: AssessmentStatus;
    canSubmit?: boolean;
    configJson?: unknown;
    answers: Array<{
      id: string;
      questionKey: string;
      answerType: AssessmentAnswerType;
      valueBoolean?: boolean | null;
      valueText?: string | null;
      valueNumber?: string | null;
      valueJson?: unknown;
      answeredAt?: string | null;
    }>;
  }>;
  childTickets?: Array<{
    id: string;
    ticketNo: string;
    title: string;
    unitName?: string | null;
    status: TicketStatus;
    assigneeName?: string | null;
  }>;
  materials?: Array<{
    id: string;
    name: string;
    category: "CONSUMABLE" | "EQUIPMENT";
    quantity: string;
    unit: string;
    note?: string | null;
    addedByName: string;
    createdAt: string;
  }>;
  vehicleUsage?: {
    id: string;
    vehicleUsed: boolean;
    arventoNode?: string | null;
    arventoVehicleLabel?: string | null;
    usageDate?: string | null;
    entryAt?: string | null;
    exitAt?: string | null;
    vehicleStatusLastSeenAt?: string | null;
    note?: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  canManageMaterials?: boolean;
  canManageVehicleUsage?: boolean;
  arventoAvailable?: boolean;
  arventoMessage?: string | null;
  attachments?: Array<{
    id: string;
    name: string;
    sizeLabel: string;
    createdAt: string;
  }>;
};
