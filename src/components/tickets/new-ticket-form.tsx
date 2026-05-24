"use client";

import * as React from "react";
import { startTransition, useActionState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ApprovalRole, LeaveDuration, LeaveType, RequestClass, TicketPriority } from "@prisma/client";
import { AlertTriangle, ArrowLeft, Banknote, BriefcaseBusiness, Building2, Check, ChevronRight, ClipboardList, FileText, PackageCheck, PlusCircle, RotateCcw, Settings2, UserRoundPlus, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  createTicketAction,
  type TicketActionState,
} from "@/app/actions/tickets";
import { DocumentWorkspace } from "@/components/documents/document-workspace";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useUiConfig } from "@/components/ui-config-provider";
import { useAppShell } from "@/components/app-shell";
import { HelpHint } from "@/components/ui/help-hint";

type IssueTemplateOption = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  requestCategoryKey: string | null;
  serviceAreaKey: string | null;
  intakeSchemaJson?: unknown;
  requestClass: RequestClass;
  requiresApproval: boolean;
  approvalLevels: number;
  approvalRoles: ApprovalRole[];
};

type IssueGroupOption = {
  id: number;
  key: string;
  name: string;
  description: string | null;
  templates: IssueTemplateOption[];
};

type RequesterOption = {
  id: string;
  fullName: string;
  email: string;
  windowsUsername: string | null;
  role?: string;
};

type DepartmentOption = {
  id: string;
  name: string;
  managerId: string;
  managerName: string | null;
  members: Array<{
    id: string;
    fullName: string;
    role: string;
  }>;
};

type NewTicketFormProps = {
  currentUser: RequesterOption;
  requesterOptions: RequesterOption[];
  issueGroups: IssueGroupOption[];
  departments: DepartmentOption[];
  requestCategories: Array<{
    key: string;
    label: string;
    description: string;
  }>;
  serviceAreas: Array<{
    key: string;
    label: string;
    description: string;
  }>;
  embedded?: boolean;
  initialRequestCategory?: string | null;
  initialDocumentTab?: "create" | "process" | "library";
  initialDocumentId?: string | null;
  documentWorkspace?: Omit<React.ComponentProps<typeof DocumentWorkspace>, "activeTab">;
};

const initialTicketActionState: TicketActionState = {
  status: "idle",
};

type IntakeFieldConfig = {
  key: string;
  label?: string;
  type?: "text" | "textarea" | "number" | "boolean" | "select";
  placeholder?: string;
  required?: boolean;
  options?: Array<{
    label: string;
    value: string;
  }>;
  helpText?: string;
};

const DOCUMENT_REQUEST_CATEGORY = {
  key: "documents",
  label: "Evrak İşlemleri",
  description: "Antetli evrak oluşturun, havuza alın ve daha sonra sürece bağlayın.",
} as const;

export function NewTicketForm({
  currentUser,
  requesterOptions,
  issueGroups,
  departments,
  requestCategories,
  serviceAreas,
  embedded = false,
  initialRequestCategory = null,
  initialDocumentTab = "create",
  initialDocumentId = null,
  documentWorkspace,
}: NewTicketFormProps) {
  const { labels } = useUiConfig();
  const { setNavigationGuard } = useAppShell();
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const formRef = React.useRef<HTMLFormElement>(null);
  const scrollPanelRef = React.useRef<HTMLDivElement>(null);
  const [state, formAction, isPending] = useActionState(createTicketAction, initialTicketActionState);
  const [selectedRequesterId, setSelectedRequesterId] = React.useState(currentUser.id);
  const [requestCategory, setRequestCategory] = React.useState<string | null>(initialRequestCategory);
  const [serviceAreaId, setServiceAreaId] = React.useState<string | null>(null);
  const [groupId, setGroupId] = React.useState<number | null>(null);
  const [templateId, setTemplateId] = React.useState<number | null>(null);
  const [targetUnitId, setTargetUnitId] = React.useState<string>("");
  const [targetAssigneeId, setTargetAssigneeId] = React.useState<string>("");
  const [priority, setPriority] = React.useState<TicketPriority>(TicketPriority.MEDIUM);
  const [hasUnsavedChanges, setHasUnsavedChanges] = React.useState(false);
  const [documentTab, setDocumentTab] = React.useState<"create" | "process" | "library" | null>(
    initialDocumentId ? "create" : initialDocumentTab !== "create" ? initialDocumentTab : null
  );
  const availableRequestCategories = React.useMemo(
    () =>
      requestCategories.some((category) => category.key === DOCUMENT_REQUEST_CATEGORY.key)
        ? requestCategories
        : [...requestCategories, DOCUMENT_REQUEST_CATEGORY],
    [requestCategories]
  );
  const isDocumentCategory = requestCategory === DOCUMENT_REQUEST_CATEGORY.key;

  const templates = issueGroups.flatMap((group) =>
    group.templates.map((template) => ({
      ...template,
      groupId: group.id,
      groupName: group.name,
      groupKey: group.key,
      requestCategory: template.requestCategoryKey ?? "procurement",
      serviceAreaKey: template.serviceAreaKey ?? "technical",
    }))
  );
  const categoryTemplates = requestCategory
    ? templates.filter((template) => template.requestCategory === requestCategory)
    : [];
  const shouldUseServiceAreaStep = !isDocumentCategory && (requestCategory === "incident" || requestCategory === "task");
  const availableServiceAreas = categoryTemplates.length && shouldUseServiceAreaStep
    ? serviceAreas.filter((serviceArea) =>
        categoryTemplates.some((template) => template.serviceAreaKey === serviceArea.key)
      )
    : [];
  const filteredTemplates = shouldUseServiceAreaStep
    ? serviceAreaId
      ? categoryTemplates.filter((template) => template.serviceAreaKey === serviceAreaId)
      : []
    : categoryTemplates;
  const selectedGroup = issueGroups.find((group) => group.id === groupId) ?? null;
  const selectedTemplate =
    templates.find((template) => template.id === templateId) ?? null;
  const selectedServiceArea = serviceAreaId
    ? serviceAreas.find((serviceArea) => serviceArea.key === serviceAreaId) ?? null
    : null;
  const selectedDepartment = departments.find((department) => department.id === targetUnitId) ?? null;
  const selectedRequester = requesterOptions.find((requester) => requester.id === selectedRequesterId) ?? currentUser;
  const departmentMembers = selectedDepartment?.members ?? [];
  const canCreateForOthers = currentUser.role === "DIRECTOR" || currentUser.role === "UNIT_MANAGER" || currentUser.role === "MANAGER";
  const draftStorageKey = React.useMemo(() => `iticket:new-ticket-draft:${currentUser.id}`, [currentUser.id]);
  const needsCustomIssue = selectedTemplate?.slug.endsWith("diger") ?? false;
  const isLeaveRequest = selectedTemplate?.slug === "izin-talebi";
  const intakeFields = getIntakeFields(selectedTemplate?.intakeSchemaJson);
  const requiresTargetDepartment =
    !isLeaveRequest && (selectedTemplate?.requestClass === RequestClass.REQUEST || selectedTemplate?.requestClass === RequestClass.TASK);
  const allowsTargetPerson = selectedTemplate?.requestClass === RequestClass.TASK;
  const totalSteps = isDocumentCategory || shouldUseServiceAreaStep ? 4 : 3;
  const activeStep = !requestCategory
    ? 1
    : isDocumentCategory
      ? 2
      : shouldUseServiceAreaStep
        ? !serviceAreaId
          ? 2
          : !templateId
            ? 3
            : 4
        : !templateId
          ? 2
          : 3;
  const progressWidth = `${(activeStep / totalSteps) * 100}%`;
  const isFlowActive = Boolean(requestCategory || serviceAreaId || templateId);
  const selectedCategoryLabel = requestCategory
    ? (availableRequestCategories.find((entry) => entry.key === requestCategory)?.label ?? requestCategory)
    : null;
  const stepTransition = React.useMemo(
    () => (prefersReducedMotion ? { duration: 0 } : { duration: 0.28, ease: [0.22, 0.72, 0, 1] as const }),
    [prefersReducedMotion],
  );

  const recomputeDirtyState = React.useCallback(() => {
    const hasStructuredChanges =
      Boolean(requestCategory || serviceAreaId || groupId || templateId || targetUnitId || targetAssigneeId) ||
      selectedRequesterId !== currentUser.id ||
      priority !== TicketPriority.MEDIUM;

    const formElement = formRef.current;
    const hasTextualChanges = formElement
      ? Array.from(formElement.elements).some((field) => {
          if (
            !(field instanceof HTMLInputElement) &&
            !(field instanceof HTMLTextAreaElement) &&
            !(field instanceof HTMLSelectElement)
          ) {
            return false;
          }

          if (field instanceof HTMLInputElement && ["hidden", "submit", "button"].includes(field.type)) {
            return false;
          }

          if (field instanceof HTMLSelectElement) {
            return false;
          }

          return field.value.trim().length > 0;
        })
      : false;

    setHasUnsavedChanges(hasStructuredChanges || hasTextualChanges);
  }, [currentUser.id, groupId, priority, requestCategory, selectedRequesterId, serviceAreaId, targetAssigneeId, targetUnitId, templateId]);

  React.useEffect(() => {
    recomputeDirtyState();
  }, [recomputeDirtyState]);

  React.useEffect(() => {
    if (!allowsTargetPerson && targetAssigneeId) {
      setTargetAssigneeId("");
    }
  }, [allowsTargetPerson, targetAssigneeId]);

  React.useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const rawDraft = window.localStorage.getItem(draftStorageKey);
    if (!rawDraft) {
      return;
    }

    try {
      const draft = JSON.parse(rawDraft) as {
        selectedRequesterId?: string;
        requestCategory?: string | null;
        serviceAreaId?: string | null;
        groupId?: number | null;
        templateId?: number | null;
        targetUnitId?: string;
        targetAssigneeId?: string;
        priority?: TicketPriority;
        fieldValues?: Record<string, string>;
      };

      setSelectedRequesterId(draft.selectedRequesterId && requesterOptions.some((item) => item.id === draft.selectedRequesterId) ? draft.selectedRequesterId : currentUser.id);
      setRequestCategory(draft.requestCategory ?? null);
      setServiceAreaId(draft.serviceAreaId ?? null);
      setGroupId(draft.groupId ?? null);
      setTemplateId(draft.templateId ?? null);
      setTargetUnitId(draft.targetUnitId ?? "");
      setTargetAssigneeId(draft.targetAssigneeId ?? "");
      setPriority(draft.priority ?? TicketPriority.MEDIUM);

      window.setTimeout(() => {
        const formElement = formRef.current;
        if (!formElement || !draft.fieldValues) {
          return;
        }

        for (const [name, value] of Object.entries(draft.fieldValues)) {
          const field = formElement.elements.namedItem(name);
          if (
            field instanceof HTMLInputElement ||
            field instanceof HTMLTextAreaElement ||
            field instanceof HTMLSelectElement
          ) {
            field.value = value;
          }
        }
      }, 0);
    } catch {
      window.localStorage.removeItem(draftStorageKey);
    }
  }, [currentUser.id, draftStorageKey, requesterOptions]);

  React.useEffect(() => {
    if (!hasUnsavedChanges) {
      setNavigationGuard(null);
      return;
    }

    setNavigationGuard({
      message: "Talep henüz tamamlanmadı. Sayfadan çıkmak istiyor musunuz?",
    });

    return () => {
      setNavigationGuard(null);
    };
  }, [hasUnsavedChanges, setNavigationGuard]);

  React.useEffect(() => {
    if (!scrollPanelRef.current) {
      return;
    }

    scrollPanelRef.current.scrollTo({ top: 0, behavior: "smooth" });
  }, [activeStep, requestCategory, serviceAreaId, templateId, documentTab]);

  function getApprovalSummary(template: IssueTemplateOption | null) {
    if (!template?.requiresApproval) {
      return "Doğrudan akış";
    }

    if (template.approvalRoles.length > 0) {
      return template.approvalRoles.map((role) => labels.approvalRole[role]).join(" → ");
    }

    return `${template.approvalLevels} seviye onay`;
  }

  const clearDraft = React.useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(draftStorageKey);
    }
  }, [draftStorageKey]);

  const resetFlow = React.useCallback(() => {
    formRef.current?.reset();
    setSelectedRequesterId(currentUser.id);
    setRequestCategory(null);
    setServiceAreaId(null);
    setGroupId(null);
    setTemplateId(null);
    setTargetUnitId("");
    setTargetAssigneeId("");
    setPriority(TicketPriority.MEDIUM);
    setDocumentTab(null);
    setHasUnsavedChanges(false);
    clearDraft();
  }, [currentUser.id, clearDraft]);

  const embeddedStepActions = embedded && isFlowActive ? (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" onClick={goBack} className="gap-2">
        <ArrowLeft className="h-4 w-4" />
        Geri
      </Button>
      <Button type="button" variant="ghost" onClick={resetFlow} className="gap-2">
        <RotateCcw className="h-4 w-4" />
        Temizle
      </Button>
    </div>
  ) : undefined;

  React.useEffect(() => {
    if (state.status === "success") {
      startTransition(() => {
        setHasUnsavedChanges(false);
      });
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(draftStorageKey);
      }
      formRef.current?.reset();
      resetFlow();
      setSelectedRequesterId(currentUser.id);
      router.push("/tickets");
    }
  }, [currentUser.id, draftStorageKey, router, resetFlow, state.status]);

  function saveDraft() {
    if (typeof window === "undefined") {
      return;
    }

    const formElement = formRef.current;
    const fieldValues: Record<string, string> = {};

    if (formElement) {
      Array.from(formElement.elements).forEach((field) => {
        if (
          (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) &&
          field.name &&
          field.type !== "hidden" &&
          field.type !== "submit" &&
          field.type !== "button" &&
          field.type !== "file"
        ) {
          fieldValues[field.name] = field.value;
        }
      });
    }

    window.localStorage.setItem(
      draftStorageKey,
      JSON.stringify({
        selectedRequesterId,
        requestCategory,
        serviceAreaId,
        groupId,
        templateId,
        targetUnitId,
        targetAssigneeId,
        priority,
        fieldValues,
      }),
    );
    setHasUnsavedChanges(true);
  }

  function goBack() {
    if (templateId) {
      setGroupId(null);
      setTemplateId(null);
      setTargetUnitId("");
      setTargetAssigneeId("");
      return;
    }

    if (serviceAreaId) {
      setServiceAreaId(null);
      setGroupId(null);
      setTemplateId(null);
      return;
    }

    if (requestCategory) {
      setRequestCategory(null);
      setServiceAreaId(null);
      return;
    }
  }

  function jumpToStep(step: 1 | 2 | 3 | 4) {
    if (step === 1) {
      resetFlow();
      return;
    }

    if (step === 2 && requestCategory && shouldUseServiceAreaStep) {
      setServiceAreaId(null);
      setGroupId(null);
      setTemplateId(null);
      setTargetUnitId("");
      setTargetAssigneeId("");
      return;
    }

    if (step === 2 && requestCategory && !shouldUseServiceAreaStep) {
      setGroupId(null);
      setTemplateId(null);
      setTargetUnitId("");
      setTargetAssigneeId("");
      return;
    }

    if (step === 3 && (serviceAreaId || !shouldUseServiceAreaStep)) {
      if (!shouldUseServiceAreaStep) {
        return;
      }
      setGroupId(null);
      setTemplateId(null);
      setTargetUnitId("");
      setTargetAssigneeId("");
    }
  }

  const formContent = (
    <form
      ref={formRef}
      action={formAction}
      encType="multipart/form-data"
      className="premium-grid grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_380px] xl:grid-cols-[minmax(0,1.55fr)_420px]"
      onInputCapture={() => recomputeDirtyState()}
      onChangeCapture={() => recomputeDirtyState()}
    >
      <input type="hidden" name="issueGroupId" value={groupId ?? ""} />
      <input type="hidden" name="issueTemplateId" value={templateId ?? ""} />
      <input type="hidden" name="targetUnitId" value={targetUnitId} />
      <input type="hidden" name="targetAssigneeId" value={targetAssigneeId} />


      <div className="order-2 lg:order-1 lg:min-h-0 lg:min-w-0">
        <div className="space-y-5 lg:min-w-0">
          <div ref={scrollPanelRef} className="lg:min-w-0 lg:pr-2">
            <AnimatePresence mode="wait" initial={false}>
          {!requestCategory ? (
            <motion.section
              key="request-category"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -10, scale: 0.99 }}
              transition={stepTransition}
              className="space-y-4"
            >
              <StepTitle
                step="1"
                title="Ne başlatmak istiyorsunuz?"
                helpText="Arıza için sorun kaydı, satın alım için ihtiyaç kaydı, izin için başvuru, görev için operasyon işi veya evrak işlemi başlatın."
                actions={embeddedStepActions}
              />
              <div className="grid gap-3 lg:grid-cols-3">
                {availableRequestCategories.map((category) => {
                  const entry = category.key;
                  const isActive = entry === requestCategory;
                  const icon =
                    entry === "incident"
                      ? AlertTriangle
                      : entry === "procurement"
                        ? PackageCheck
                        : entry === "leave"
                          ? UserRoundPlus
                          : entry === "documents"
                            ? FileText
                            : ClipboardList;

                  return (
                    <button
                      key={entry}
                      type="button"
                      onClick={() => {
                        setRequestCategory(entry);
                        setServiceAreaId(null);
                        setGroupId(null);
                        setTemplateId(null);
                      }}
                      className={cn(
                        "interactive-panel group flex min-h-[132px] items-center justify-between gap-4 rounded-[28px] border px-5 py-5 text-left",
                        isActive
                          ? "border-primary bg-primary/10 shadow-sm"
                          : "border-border bg-background hover:border-primary/40 hover:bg-accent/60"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-4">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-3xl bg-primary/12 text-primary">
                          {React.createElement(icon, { className: "h-6 w-6" })}
                        </div>
                        <div className="min-w-0">
                          <p className="text-lg font-semibold text-foreground">{category.label}</p>
                          <p className="mt-1 text-sm leading-6 text-muted-foreground md:text-base">{category.description}</p>
                        </div>
                      </div>
                      <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/70 bg-background/80 text-muted-foreground transition group-hover:text-foreground sm:flex">
                        <ChevronRight className="h-4 w-4" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.section>
          ) : null}

          {requestCategory && shouldUseServiceAreaStep && !serviceAreaId ? (
            <motion.section
              key="service-area"
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={{ duration: 0.24 }}
              className="space-y-4"
            >
              <StepTitle
                step="2"
                title="İş alanını seç"
                helpText="Bu adım, ilgili kayıt tiplerini daha hızlı daraltmak için gösterilir."
                actions={embeddedStepActions}
              />
              <div className="grid gap-3 md:grid-cols-2">
                {availableServiceAreas.map((serviceArea) => {
                  const isActive = serviceArea.key === serviceAreaId;
                  const Icon = serviceAreaIcons[serviceArea.key] ?? Settings2;

                  return (
                    <button
                      key={serviceArea.key}
                      type="button"
                      onClick={() => {
                        setServiceAreaId(serviceArea.key);
                        setGroupId(null);
                        setTemplateId(null);
                        setTargetUnitId("");
                        setTargetAssigneeId("");
                      }}
                      className={cn(
                        "interactive-panel flex items-start gap-4 rounded-3xl border p-5 text-left",
                        isActive
                          ? "border-primary bg-primary/10 shadow-sm"
                          : "border-border bg-background hover:border-primary/40 hover:bg-accent/60"
                      )}
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-lg font-semibold text-foreground">{serviceArea.label}</p>
                        <p className="mt-1 text-sm leading-6 text-muted-foreground md:text-base">{serviceArea.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.section>
          ) : null}

          {isDocumentCategory ? (
            <motion.section
              key="documents"
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={{ duration: 0.24 }}
              className="space-y-4"
              onAnimationStart={() => {
                scrollPanelRef.current?.scrollTo({ top: 0, behavior: "instant" });
              }}
            >
              <StepTitle
                step="2"
                title="Evrak işlemini seç"
                helpText="Önce antetli evrağı hazırlayın, sonra gerekirse onay veya işlem sürecine bağlayın."
                actions={embeddedStepActions}
              />
              <div className="grid gap-3 md:grid-cols-3">
                <DocumentModeButton
                  icon={<FileText className="h-6 w-6" />}
                  title="Evrak oluştur"
                  description="Şablon ve antet seçerek yeni evrak hazırlayın."
                  active={documentTab === "create"}
                  onClick={() => setDocumentTab("create")}
                />
                <DocumentModeButton
                  icon={<ClipboardList className="h-6 w-6" />}
                  title="Evrağı işleme al"
                  description="Hazırladığınız evrağı onay veya operasyon akışına bağlayın."
                  active={documentTab === "process"}
                  onClick={() => setDocumentTab("process")}
                />
                <DocumentModeButton
                  icon={<PackageCheck className="h-6 w-6" />}
                  title="Evrak havuzu"
                  description="Oluşturulmuş evrakları görüntüleyin ve taslakları yönetin."
                  active={documentTab === "library"}
                  onClick={() => setDocumentTab("library")}
                />
              </div>
              {documentWorkspace && documentTab ? (
                <div className="pt-2">
                  <DocumentWorkspace
                    {...documentWorkspace}
                    activeTab={documentTab}
                    selectedDocumentId={documentTab === "create" ? initialDocumentId : null}
                    navigationBasePath="/request?category=documents"
                  />
                </div>
              ) : null}
            </motion.section>
          ) : null}

          {requestCategory && !isDocumentCategory && (!shouldUseServiceAreaStep || serviceAreaId) && !templateId ? (
            <motion.section
              key="template"
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={{ duration: 0.24 }}
              className="space-y-4"
            >
              <StepTitle
                step={shouldUseServiceAreaStep ? "3" : "2"}
                title="Kayıt tipini seç"
                helpText="En yakın seçeneği belirleyin. Uygun başlık yoksa ilgili 'Diğer' kaydını kullanın."
                actions={embeddedStepActions}
              />
              <div className="rounded-[28px] border border-border/60 bg-card/50 p-2">
                <div className="max-h-[min(56vh,560px)] overflow-y-auto pr-1">
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {filteredTemplates.map((template) => {
                      const isActive = template.id === templateId;
                      return (
                        <button
                          key={template.id}
                          type="button"
                          onClick={() => {
                            setGroupId(template.groupId);
                            setTemplateId(template.id);
                            setTargetUnitId("");
                            setTargetAssigneeId("");
                          }}
                          className={cn(
                            "interactive-panel flex min-h-[128px] items-start gap-4 rounded-2xl border px-4 py-4 text-left",
                            isActive
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background hover:border-primary/40 hover:bg-accent/60"
                          )}
                        >
                          <div
                            className={cn(
                              "flex h-7 w-7 items-center justify-center rounded-full border",
                              isActive ? "border-primary-foreground/40 bg-primary-foreground/10" : "border-border"
                            )}
                          >
                            {isActive ? <Check className="h-4 w-4" /> : null}
                          </div>
                          <div className="min-w-0">
                            <p className="text-base font-semibold leading-7">{template.title}</p>
                            <p
                              className={cn(
                                "mt-2 text-sm leading-6",
                                isActive ? "text-primary-foreground/85" : "text-muted-foreground"
                              )}
                            >
                              {template.groupName}
                              {` • ${getApprovalSummary(template)}`}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </motion.section>
          ) : null}

          {templateId && !isDocumentCategory ? (
            <motion.section
              key="details"
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={{ duration: 0.24 }}
              className="space-y-5"
            >
              <StepTitle
                step="4"
                title="Detayları girin"
                helpText="Kaydı açan kullanıcı, öncelik ve açıklama bilgilerini doldurun."
                actions={embeddedStepActions}
              />
              <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-start">
                <div className="surface-2 rounded-3xl border p-5">
                  <p className="text-sm font-medium text-muted-foreground">Talep sahibi</p>
                  {canCreateForOthers ? (
                    <div className="mt-3 space-y-3">
                      <Select name="requesterId" value={selectedRequesterId} onChange={(event) => setSelectedRequesterId(event.target.value)} className="rounded-2xl px-4">
                        {requesterOptions.map((requester) => (
                          <option key={requester.id} value={requester.id}>
                            {requester.fullName}
                          </option>
                        ))}
                      </Select>
                      <div>
                        <p className="text-lg font-semibold text-foreground">{selectedRequester.fullName}</p>
                        <p className="text-sm text-muted-foreground">{selectedRequester.email}</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <input type="hidden" name="requesterId" value={selectedRequesterId} />
                      <p className="mt-2 text-lg font-semibold text-foreground">{currentUser.fullName}</p>
                      <p className="text-sm text-muted-foreground">{currentUser.email}</p>
                    </>
                  )}
                </div>

                <div className="surface-2 rounded-3xl border p-5 lg:min-w-64">
                  <label className="mb-3 flex items-center gap-2 text-sm font-medium text-foreground">Öncelik <HelpHint label="Acil seçeneğini yalnızca işi durduran veya hızlı aksiyon gerektiren durumlarda kullanın." side="left" /></label>
                  <Select
                    name="priority"
                    value={priority}
                    onChange={(event) => setPriority(event.target.value as TicketPriority)}
                    className="rounded-2xl px-4"
                  >
                    <option value={TicketPriority.LOW}>{labels.ticketPriority[TicketPriority.LOW]}</option>
                    <option value={TicketPriority.MEDIUM}>{labels.ticketPriority[TicketPriority.MEDIUM]}</option>
                    <option value={TicketPriority.HIGH}>{labels.ticketPriority[TicketPriority.HIGH]}</option>
                    <option value={TicketPriority.URGENT}>{labels.ticketPriority[TicketPriority.URGENT]}</option>
                  </Select>
                  {priority === TicketPriority.URGENT ? (
                    <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      Acil önceliği yalnızca işi durduran durumlarda seçin.
                    </p>
                  ) : null}

                </div>
              </div>

              {isLeaveRequest ? (
                <section className="grid gap-4 lg:grid-cols-2">
                  <div className="surface-2 rounded-3xl border p-5">
                    <label className="mb-3 block text-sm font-medium text-foreground">İzin türü</label>
                    <Select name="leaveType" defaultValue={LeaveType.ANNUAL} className="rounded-2xl px-4">
                      <option value={LeaveType.ANNUAL}>{labels.leaveType[LeaveType.ANNUAL]}</option>
                      <option value={LeaveType.SICK}>{labels.leaveType[LeaveType.SICK]}</option>
                      <option value={LeaveType.EXCUSE}>{labels.leaveType[LeaveType.EXCUSE]}</option>
                      <option value={LeaveType.UNPAID}>{labels.leaveType[LeaveType.UNPAID]}</option>
                      <option value={LeaveType.MATERNITY}>{labels.leaveType[LeaveType.MATERNITY]}</option>
                      <option value={LeaveType.PATERNITY}>{labels.leaveType[LeaveType.PATERNITY]}</option>
                      <option value={LeaveType.OTHER}>{labels.leaveType[LeaveType.OTHER]}</option>
                    </Select>
                  </div>
                  <div className="surface-2 rounded-3xl border p-5">
                    <label className="mb-3 block text-sm font-medium text-foreground">Süre tipi</label>
                    <Select name="leaveDuration" defaultValue={LeaveDuration.FULL_DAY} className="rounded-2xl px-4">
                      <option value={LeaveDuration.FULL_DAY}>{labels.leaveDuration[LeaveDuration.FULL_DAY]}</option>
                      <option value={LeaveDuration.HALF_DAY}>{labels.leaveDuration[LeaveDuration.HALF_DAY]}</option>
                    </Select>
                  </div>
                  <div className="surface-2 rounded-3xl border p-5">
                    <label className="mb-3 block text-sm font-medium text-foreground">Başlangıç tarihi</label>
                    <input name="leaveStartDate" type="date" className="native-field" required />
                  </div>
                  <div className="surface-2 rounded-3xl border p-5">
                    <label className="mb-3 block text-sm font-medium text-foreground">Bitiş tarihi</label>
                    <input name="leaveEndDate" type="date" className="native-field" required />
                  </div>
                  <div className="surface-2 rounded-3xl border p-5 lg:col-span-2">
                    <p className="text-xs text-muted-foreground">
                      {currentUser.role === "UNIT_MANAGER"
                        ? "İzin talebi doğrudan İnsan Kaynakları kuyruğuna düşer."
                        : "İzin talebi önce yöneticinizin onayına gider. Onaylandığında İnsan Kaynaklarına düşer."}
                    </p>
                  </div>
                </section>
              ) : null}

              {requiresTargetDepartment ? (
                <section className="grid gap-4 lg:grid-cols-2">
                  <div className="surface-2 rounded-3xl border p-5">
                    <label className="mb-3 flex items-center gap-2 text-sm font-medium text-foreground">İşin düşeceği departman <HelpHint label="Talebinizin hangi birim tarafından karşılanacağını burada belirlersiniz." /></label>
                    <Select
                      value={targetUnitId}
                      onChange={(event) => {
                        setTargetUnitId(event.target.value);
                        setTargetAssigneeId("");
                      }}
                      className="rounded-2xl px-4"
                    >
                      <option value="">Departman seç</option>
                      {departments.map((department) => (
                        <option key={department.id} value={department.id}>
                          {department.name}
                        </option>
                      ))}
                    </Select>
                    {selectedTemplate?.requestClass === RequestClass.REQUEST ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Kayıt onay sonrasında ilgili departmana yönlenir.
                      </p>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        İş doğrudan seçilen departmana yönlenir.
                      </p>
                    )}
                  </div>

                  {allowsTargetPerson ? (
                    <div className="surface-2 rounded-3xl border p-5">
                      <label className="mb-3 flex items-center gap-2 text-sm font-medium text-foreground">İşin düşeceği kişi <HelpHint label="Belirli bir kişiye yönlendirmek istiyorsanız seçin. Boş bırakırsanız kayıt birim iş listesine düşer." /></label>
                      <Select
                        value={targetAssigneeId}
                        onChange={(event) => setTargetAssigneeId(event.target.value)}
                        className="rounded-2xl px-4"
                      >
                        <option value="">Departman yöneticisi veya varsayılan kişi</option>
                        {departmentMembers.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.fullName}
                          </option>
                        ))}
                      </Select>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Kişi seçmezsen kayıt doğrudan birim iş listesine düşer ve uygun personel tarafından sahiplenilir.
                      </p>
                    </div>
                  ) : null}
                </section>
              ) : null}

              {needsCustomIssue ? (
                <section className="space-y-4">
                  <p className="text-sm font-medium text-foreground">Başlığı yaz</p>
                  <input
                    name="customIssueText"
                    placeholder="Örnek: Depo için ek barkod okuyucu ihtiyacı"
                    className="native-field focus-ring h-12 rounded-2xl px-4"
                  />
                </section>
              ) : null}

              <section className="space-y-4">
                  <p className="text-sm font-medium text-foreground">{isLeaveRequest ? "Açıklama veya not ekleyin" : "Açıklamayı yazın"}</p>
                <Textarea
                  name="description"
                  placeholder={isLeaveRequest ? "Örnek: İzin nedeni veya ek açıklama" : "Örnek: İhtiyacın nedeni, beklenen teslim tarihi veya yaşanan sorunun detayı"}
                  rows={4}
                  className="rounded-2xl px-4 py-3"
                />
              </section>

              {intakeFields.length > 0 ? (
                <section className="space-y-4">
                  <p className="text-sm font-medium text-foreground">İhtiyaç detaylarını girin</p>
                  <div className="grid gap-4 lg:grid-cols-2">
                    {intakeFields.map((field) => (
                      <div
                        key={field.key}
                        className={cn(
                          "surface-2 rounded-3xl border p-5",
                          field.type === "textarea" ? "lg:col-span-2" : ""
                        )}
                      >
                        <label className="mb-3 flex items-center gap-2 text-sm font-medium text-foreground">{field.label ?? humanizeKey(field.key)}{field.helpText ? <HelpHint label={field.helpText} /> : null}</label>
                        <DynamicIntakeField field={field} />
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <section className="space-y-4">
                <p className="text-sm font-medium text-foreground">Dosya ve ekler</p>
                <div className="surface-2 rounded-3xl border p-5">
                  <label className="mb-3 block text-sm font-medium text-foreground">Destekleyici dosyalar</label>
                  <input
                    name="attachments"
                    type="file"
                    multiple
                    className="native-field"
                    accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.txt,.zip"
                  />
                  <p className="mt-2 text-xs text-muted-foreground">
                    En fazla 5 dosya ekleyebilirsiniz. Her dosya için üst sınır 10 MB.
                  </p>
                </div>
              </section>

              <section className="overflow-hidden rounded-[32px] border border-primary/20 bg-gradient-to-br from-primary/12 via-background to-accent/40 shadow-[var(--shadow-md)]">
                <div className="grid gap-5 p-6 lg:grid-cols-[1fr_auto] lg:items-center">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary/80">Göndermeden önce kontrol edin</p>
                    <p className="text-2xl font-semibold tracking-[-0.03em] text-foreground">{selectedTemplate?.title ?? "Kayıt tipi seçilmedi"}</p>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {selectedServiceArea ? <span className="rounded-full border border-primary/15 bg-background/80 px-3 py-1.5 font-medium text-foreground shadow-[var(--shadow-xs)]">{selectedServiceArea.label}</span> : null}
                      <span className="rounded-full border border-primary/15 bg-background/80 px-3 py-1.5 font-medium text-foreground shadow-[var(--shadow-xs)]">{selectedGroup?.name ?? "-"}</span>
                      <span className="rounded-full border border-primary/15 bg-background/80 px-3 py-1.5 font-medium text-foreground shadow-[var(--shadow-xs)]">{requestCategory ? (availableRequestCategories.find((entry) => entry.key === requestCategory)?.label ?? requestCategory) : "-"}</span>
                      <span className="rounded-full border border-primary/15 bg-background/80 px-3 py-1.5 font-medium text-foreground shadow-[var(--shadow-xs)]">Öncelik: {labels.ticketPriority[priority]}</span>
                      <span className="rounded-full border border-primary/15 bg-background/80 px-3 py-1.5 font-medium text-foreground shadow-[var(--shadow-xs)]">
                        {getApprovalSummary(selectedTemplate)}
                      </span>
                      {selectedDepartment ? (
                        <span className="rounded-full border border-primary/15 bg-background/80 px-3 py-1.5 font-medium text-foreground shadow-[var(--shadow-xs)]">{selectedDepartment.name}</span>
                      ) : null}
                      {intakeFields.length > 0 ? (
                        <span className="rounded-full border border-primary/15 bg-background/80 px-3 py-1.5 font-medium text-foreground shadow-[var(--shadow-xs)]">{intakeFields.length} keşif girdisi</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="space-y-2 lg:min-w-56">
                    <Button type="button" variant="outline" className="h-11 w-full rounded-2xl" onClick={saveDraft}>
                      Taslağı kaydet
                    </Button>
                    <Button type="submit" size="lg" className="h-12 w-full gap-2 rounded-2xl text-base shadow-[var(--shadow-sm)]" disabled={isPending}>
                      <PlusCircle className="h-4 w-4" />
                      {isPending ? "Gönderiliyor..." : "Kaydı başlat"}
                    </Button>
                    {state.message ? (
                      <p
                        className={cn(
                          "text-sm font-medium",
                          state.status === "success" ? "text-emerald-700" : "text-red-700"
                        )}
                      >
                        {state.message}
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>
            </motion.section>
          ) : null}
            </AnimatePresence>
          </div>
        </div>
      </div>

      <aside className="order-1 lg:order-2 lg:min-h-0 lg:min-w-0 lg:self-start">
        <div className="sticky top-24 w-full">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={stepTransition}
          className="hero-panel modern-surface w-full space-y-5 rounded-[32px] p-5 md:p-6"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Talep akışı <HelpHint label="Tamamlanan adımlara geri dönerek seçiminizi değiştirebilirsiniz." /></p>
                <h3 className="mt-2 text-2xl font-semibold text-foreground">Adım {activeStep}/{totalSteps}</h3>
              </div>
            </div>
            <div className="overflow-hidden rounded-full bg-muted/90">
              <motion.div
                className="h-2 rounded-full bg-primary"
                initial={false}
                animate={{ width: progressWidth }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.4, ease: [0.22, 0, 0.18, 1] }}
              />
            </div>
          </div>

          <div className="space-y-3 lg:flex-1">
            <StepChip index={1} label={selectedCategoryLabel ?? "Talep grubu"} active={activeStep === 1} complete={Boolean(requestCategory)} onClick={() => jumpToStep(1)} vertical />
            <StepChip
              index={2}
              label={
                isDocumentCategory
                  ? "Evrak işlemi"
                  : shouldUseServiceAreaStep
                    ? selectedServiceArea?.label ?? "İş alanı"
                    : selectedTemplate?.title ?? "Talep tipi"
              }
              active={activeStep === 2}
              complete={isDocumentCategory ? Boolean(requestCategory) : shouldUseServiceAreaStep ? Boolean(serviceAreaId) : Boolean(templateId)}
              onClick={() => jumpToStep(2)}
              disabled={!requestCategory}
              vertical
            />
            <StepChip
              index={3}
              label={
                isDocumentCategory
                  ? "Evrak havuzu"
                  : shouldUseServiceAreaStep
                    ? selectedTemplate?.title ?? "Talep tipi"
                    : "Detaylar"
              }
              active={activeStep === 3}
              complete={Boolean(templateId)}
              onClick={() => jumpToStep(3)}
              disabled={!requestCategory || (shouldUseServiceAreaStep && !serviceAreaId)}
              vertical
            />
            {totalSteps === 4 ? (
              <StepChip index={4} label={isDocumentCategory ? "Sürece bağlama" : "Detaylar"} active={activeStep === 4} complete={Boolean(templateId)} disabled vertical />
            ) : null}
          </div>

          <div className="rounded-[28px] border border-border/60 bg-background/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Özet</p>
            <div className="mt-3 space-y-2 text-sm">
              <SummaryRow label="Talep grubu" value={selectedCategoryLabel ?? "Henüz seçilmedi"} />
              <SummaryRow label="İş alanı" value={isDocumentCategory ? "Evrak işlemleri" : shouldUseServiceAreaStep ? (selectedServiceArea?.label ?? "Bekleniyor") : "Gerekli değil"} />
              <SummaryRow label="Talep tipi" value={isDocumentCategory ? "Evrak oluştur / Evrağı işleme al" : selectedTemplate?.title ?? "Bekleniyor"} />
            </div>
          </div>
        </motion.div>
        </div>
      </aside>
    </form>
  );

  if (embedded) {
    return (
      <div id="request" className="space-y-5">{formContent}</div>
    );
  }

  return (
    <Card id="request" className="surface-1 border-border/70">
      <CardHeader className="space-y-2">
        <Badge className="w-fit border border-primary/20 bg-primary/10 text-primary">
          Yeni kayıt
        </Badge>
        <CardTitle className="text-2xl">Yeni kayıt oluştur</CardTitle>
      </CardHeader>
      <CardContent>{formContent}</CardContent>
    </Card>
  );
}

function DocumentModeButton({
  icon,
  title,
  description,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "interactive-panel flex min-h-[136px] items-start gap-4 rounded-[var(--radius-lg)] border px-4 py-4 text-left",
        active
          ? "border-primary bg-primary/8 shadow-[var(--shadow-sm)]"
          : "border-border bg-background hover:border-primary/30 hover:bg-accent/50",
      )}
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-primary/12 text-primary">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-base font-semibold text-foreground">{title}</p>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
    </button>
  );
}

const serviceAreaIcons: Record<string, typeof Settings2> = {
  administrative: BriefcaseBusiness,
  procurement: PackageCheck,
  finance: Banknote,
  documents: FileText,
  logistics: Building2,
  hr: UserRoundPlus,
  technical: Settings2,
  facilities: Wrench,
};

function StepTitle({ step, title, helpText, actions }: { step: string; title: string; helpText?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-4 border-primary/15 bg-primary text-xl font-bold text-primary-foreground shadow-[var(--shadow-sm)] md:h-16 md:w-16 md:text-2xl">
            {step}
          </div>
          <div className="flex items-center gap-2">
            <h3 className="text-xl font-semibold tracking-[-0.02em] text-foreground md:text-2xl">{title}</h3>
            {helpText ? <HelpHint label={helpText} /> : null}
          </div>
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

function StepChip({
  index,
  label,
  active,
  complete,
  onClick,
  disabled = false,
  vertical = false,
}: {
  index: number;
  label: string;
  active: boolean;
  complete: boolean;
  onClick?: () => void;
  disabled?: boolean;
  vertical?: boolean;
}) {
  return (
    <motion.button
      layout
      type="button"
      onClick={onClick}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -2 }}
      whileTap={disabled ? undefined : { scale: 0.992 }}
      transition={{ duration: 0.18, ease: [0.22, 0.72, 0, 1] }}
      className={cn(
        "inline-flex min-h-9 items-center gap-2 border text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-55",
        vertical ? "w-full justify-between rounded-2xl px-4 py-3 text-left" : "rounded-full px-3 py-1.5",
        active
          ? "border-primary/30 bg-primary/10 text-primary shadow-[var(--shadow-sm)]"
          : complete
            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
            : "border-border/70 bg-background text-muted-foreground"
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-background/80 text-[11px]">
          {complete ? <Check className="h-3 w-3" /> : index}
        </span>
        <span className="truncate">{label}</span>
      </span>
      {vertical || active ? <ChevronRight className="h-3.5 w-3.5 shrink-0" /> : null}
    </motion.button>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="max-w-[60%] text-right font-medium text-foreground">{value}</span>
    </div>
  );
}

function DynamicIntakeField({ field }: { field: IntakeFieldConfig }) {
  const fieldName = `intake:${field.key}`;

  if (field.type === "boolean") {
    return (
      <Select name={fieldName} defaultValue="" required={field.required} className="rounded-2xl px-4">
        <option value="">Seçin</option>
        <option value="true">Evet</option>
        <option value="false">Hayır</option>
      </Select>
    );
  }

  if (field.type === "select") {
    return (
      <Select name={fieldName} defaultValue="" required={field.required} className="rounded-2xl px-4">
        <option value="">Seçin</option>
        {(field.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  }

  if (field.type === "textarea") {
    return (
      <Textarea
        name={fieldName}
        rows={5}
        required={field.required}
        placeholder={field.placeholder}
        className="rounded-2xl px-4 py-3"
      />
    );
  }

  return (
    <input
      name={fieldName}
      type={field.type === "number" ? "number" : "text"}
      step={field.type === "number" ? "any" : undefined}
      required={field.required}
      placeholder={field.placeholder}
      className="native-field"
    />
  );
}

function getIntakeFields(value: unknown): IntakeFieldConfig[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return [];
  }

  const fields = (value as { fields?: unknown }).fields;
  if (!Array.isArray(fields)) {
    return [];
  }

  return fields
    .map((field) => normalizeIntakeField(field))
    .filter((field): field is IntakeFieldConfig => Boolean(field));
}

function normalizeIntakeField(value: unknown): IntakeFieldConfig | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const field = value as Record<string, unknown>;
  const key = typeof field.key === "string" ? field.key.trim() : "";
  if (!key) {
    return null;
  }

  const type = typeof field.type === "string" ? field.type : "text";
  const options = Array.isArray(field.options)
    ? field.options
        .map((option) => {
          if (!option || typeof option !== "object" || Array.isArray(option)) {
            return null;
          }

          const normalized = option as Record<string, unknown>;
          if (typeof normalized.value !== "string" || typeof normalized.label !== "string") {
            return null;
          }

          return { value: normalized.value, label: normalized.label };
        })
        .filter((option): option is { value: string; label: string } => Boolean(option))
    : undefined;

  return {
    key,
    label: typeof field.label === "string" ? field.label : humanizeKey(key),
    type: isIntakeFieldType(type) ? type : "text",
    placeholder: typeof field.placeholder === "string" ? field.placeholder : undefined,
    required: Boolean(field.required),
    options,
    helpText: typeof field.helpText === "string" ? field.helpText : undefined,
  };
}

function isIntakeFieldType(value: string): value is NonNullable<IntakeFieldConfig["type"]> {
  return value === "text" || value === "textarea" || value === "number" || value === "boolean" || value === "select";
}

function humanizeKey(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (letter) => letter.toLocaleUpperCase("tr-TR"));
}
