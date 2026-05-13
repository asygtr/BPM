"use client";

import * as React from "react";
import { useActionState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ApprovalRole, LeaveDuration, LeaveType, RequestClass, TicketPriority } from "@prisma/client";
import { AlertTriangle, Banknote, BriefcaseBusiness, Building2, Check, ChevronRight, ClipboardList, FileText, PackageCheck, PlusCircle, Settings2, UserRoundPlus, Wrench } from "lucide-react";
import {
  createTicketAction,
  type TicketActionState,
} from "@/app/actions/tickets";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useUiConfig } from "@/components/ui-config-provider";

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

export function NewTicketForm({
  currentUser,
  issueGroups,
  departments,
  requestCategories,
  serviceAreas,
  embedded = false,
}: NewTicketFormProps) {
  const { labels } = useUiConfig();
  const [state, formAction, isPending] = useActionState(createTicketAction, initialTicketActionState);
  const [requestCategory, setRequestCategory] = React.useState<string | null>(null);
  const [serviceAreaId, setServiceAreaId] = React.useState<string | null>(null);
  const [groupId, setGroupId] = React.useState<number | null>(null);
  const [templateId, setTemplateId] = React.useState<number | null>(null);
  const [targetUnitId, setTargetUnitId] = React.useState<string>("");
  const [targetAssigneeId, setTargetAssigneeId] = React.useState<string>("");
  const [priority, setPriority] = React.useState<TicketPriority>(TicketPriority.MEDIUM);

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
  const shouldUseServiceAreaStep = requestCategory === "incident" || requestCategory === "task";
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
  const departmentMembers = selectedDepartment?.members ?? [];
  const needsCustomIssue = selectedTemplate?.slug.endsWith("diger") ?? false;
  const isLeaveRequest = selectedTemplate?.slug === "izin-talebi";
  const intakeFields = getIntakeFields(selectedTemplate?.intakeSchemaJson);
  const requiresTargetDepartment =
    !isLeaveRequest && (selectedTemplate?.requestClass === RequestClass.REQUEST || selectedTemplate?.requestClass === RequestClass.TASK);
  const allowsTargetPerson = selectedTemplate?.requestClass === RequestClass.TASK;
  const activeStep = !requestCategory ? 1 : shouldUseServiceAreaStep && !serviceAreaId ? 2 : !templateId ? 3 : 4;
  const progressWidth = `${(activeStep / 4) * 100}%`;
  const isFlowActive = Boolean(requestCategory || serviceAreaId || templateId);

  function getApprovalSummary(template: IssueTemplateOption | null) {
    if (!template?.requiresApproval) {
      return "Doğrudan akış";
    }

    if (template.approvalRoles.length > 0) {
      return template.approvalRoles.map((role) => labels.approvalRole[role]).join(" → ");
    }

    return `${template.approvalLevels} seviye onay`;
  }

  function resetFlow() {
    setRequestCategory(null);
    setServiceAreaId(null);
    setGroupId(null);
    setTemplateId(null);
    setTargetUnitId("");
    setTargetAssigneeId("");
    setPriority(TicketPriority.MEDIUM);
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

    if (step === 3 && (serviceAreaId || !shouldUseServiceAreaStep)) {
      setGroupId(null);
      setTemplateId(null);
      setTargetUnitId("");
      setTargetAssigneeId("");
    }
  }

  const formContent = (
    <form action={formAction} className="space-y-5">
          <input type="hidden" name="issueGroupId" value={groupId ?? ""} />
          <input type="hidden" name="issueTemplateId" value={templateId ?? ""} />
          <input type="hidden" name="targetUnitId" value={targetUnitId} />
          <input type="hidden" name="targetAssigneeId" value={targetAssigneeId} />

          <div className="space-y-3">
            <div className="overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-2 rounded-full bg-primary"
                initial={false}
                animate={{ width: progressWidth }}
                transition={{ duration: 0.35, ease: [0.22, 0, 0.18, 1] }}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <StepChip index={1} label={requestCategory ? (requestCategories.find((entry) => entry.key === requestCategory)?.label ?? requestCategory) : "Talep grubu"} active={activeStep === 1} complete={Boolean(requestCategory)} onClick={() => jumpToStep(1)} />
              <StepChip index={2} label={shouldUseServiceAreaStep ? selectedServiceArea?.label ?? "İş alanı" : "Talep tipi"} active={activeStep === 2} complete={shouldUseServiceAreaStep ? Boolean(serviceAreaId) : Boolean(requestCategory)} onClick={() => jumpToStep(2)} disabled={!requestCategory || !shouldUseServiceAreaStep} />
              <StepChip index={3} label={selectedTemplate?.title ?? "Talep tipi"} active={activeStep === 3} complete={Boolean(templateId)} onClick={() => jumpToStep(3)} disabled={!requestCategory || (shouldUseServiceAreaStep && !serviceAreaId)} />
              <StepChip index={4} label="Detaylar" active={activeStep === 4} complete={Boolean(templateId)} disabled />
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {!requestCategory ? (
              <motion.section
                key="request-category"
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.985 }}
                transition={{ duration: 0.24 }}
                className="space-y-4"
              >
                <StepTitle step="1" title="Ne başlatmak istiyorsunuz?" />
              <p className="text-sm text-muted-foreground">
                Arıza için sorun kaydı, satın alım için ihtiyaç kaydı, izin için başvuru, görev için operasyon işi açın.
              </p>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {requestCategories.map((category) => {
                  const entry = category.key;
                  const isActive = entry === requestCategory;
                  const icon =
                    entry === "incident"
                      ? AlertTriangle
                      : entry === "procurement"
                        ? PackageCheck
                        : entry === "leave"
                          ? UserRoundPlus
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
                        "interactive-panel flex items-start gap-4 rounded-3xl border p-5 text-left",
                        isActive
                          ? "border-primary bg-primary/10 shadow-sm"
                          : "border-border bg-background hover:border-primary/40 hover:bg-accent/60"
                      )}
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                        {React.createElement(icon, { className: "h-5 w-5" })}
                      </div>
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-foreground">{category.label}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{category.description}</p>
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
              <StepTitle step="2" title="İş alanını seç" />
              <p className="text-sm text-muted-foreground">
                Bu adım, ilgili kayıt tiplerini daha hızlı daraltmak için gösterilir.
              </p>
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
                        <p className="text-base font-semibold text-foreground">{serviceArea.label}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{serviceArea.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
              </motion.section>
            ) : null}

            {requestCategory && (!shouldUseServiceAreaStep || serviceAreaId) && !templateId ? (
              <motion.section
                key="template"
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.985 }}
                transition={{ duration: 0.24 }}
                className="space-y-4"
              >
              <StepTitle step={shouldUseServiceAreaStep ? "3" : "2"} title="Kayıt tipini seç" />
              <p className="text-sm text-muted-foreground">
                En yakın seçeneği belirleyin. Uygun başlık yoksa ilgili “Diğer” kaydını kullanın.
              </p>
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
                        <p className="text-sm font-medium leading-6">{template.title}</p>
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
              </motion.section>
            ) : null}

            {templateId ? (
              <motion.section
                key="details"
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.985 }}
                transition={{ duration: 0.24 }}
                className="space-y-5"
              >
              <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-start">
                <div className="surface-2 rounded-3xl border p-5">
                  <p className="text-sm font-medium text-muted-foreground">Kaydı açan kullanıcı</p>
                  <p className="mt-2 text-lg font-semibold text-foreground">{currentUser.fullName}</p>
                  <p className="text-sm text-muted-foreground">{currentUser.email}</p>
                </div>

                <div className="surface-2 rounded-3xl border p-5 lg:min-w-64">
                  <label className="mb-3 block text-sm font-medium text-foreground">Öncelik</label>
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
                    <label className="mb-3 block text-sm font-medium text-foreground">İşin düşeceği departman</label>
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
                      <label className="mb-3 block text-sm font-medium text-foreground">İşin düşeceği kişi</label>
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
                  <StepTitle step="4" title="Başlığı yaz" />
                  <input
                    name="customIssueText"
                    placeholder="Örnek: Depo için ek barkod okuyucu ihtiyacı"
                    className="native-field focus-ring h-12 rounded-2xl px-4"
                  />
                </section>
              ) : null}

              <section className="space-y-4">
                  <StepTitle step={needsCustomIssue ? "5" : "4"} title={isLeaveRequest ? "Açıklama veya not ekleyin" : "Açıklamayı yazın"} />
                <Textarea
                  name="description"
                  placeholder={isLeaveRequest ? "Örnek: İzin nedeni veya ek açıklama" : "Örnek: İhtiyacın nedeni, beklenen teslim tarihi veya yaşanan sorunun detayı"}
                  rows={4}
                  className="rounded-2xl px-4 py-3"
                />
              </section>

              {intakeFields.length > 0 ? (
                <section className="space-y-4">
                  <StepTitle step={needsCustomIssue ? "6" : "5"} title="İhtiyaç detaylarını girin" />
                  <div className="grid gap-4 lg:grid-cols-2">
                    {intakeFields.map((field) => (
                      <div
                        key={field.key}
                        className={cn(
                          "surface-2 rounded-3xl border p-5",
                          field.type === "textarea" ? "lg:col-span-2" : ""
                        )}
                      >
                        <label className="mb-3 block text-sm font-medium text-foreground">{field.label ?? humanizeKey(field.key)}</label>
                        <DynamicIntakeField field={field} />
                        {field.helpText ? <p className="mt-2 text-xs text-muted-foreground">{field.helpText}</p> : null}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <section className="surface-2 rounded-3xl border p-5">
                <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-muted-foreground">Göndermeden önce kontrol edin</p>
                    <p className="text-lg font-semibold text-foreground">{selectedTemplate?.title ?? "Kayıt tipi seçilmedi"}</p>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {selectedServiceArea ? <span className="rounded-full bg-accent px-3 py-1 text-accent-foreground">{selectedServiceArea.label}</span> : null}
                      <span className="rounded-full bg-accent px-3 py-1 text-accent-foreground">{selectedGroup?.name ?? "-"}</span>
                      <span className="rounded-full bg-accent px-3 py-1 text-accent-foreground">{requestCategory ? (requestCategories.find((entry) => entry.key === requestCategory)?.label ?? requestCategory) : "-"}</span>
                      <span className="rounded-full bg-accent px-3 py-1 text-accent-foreground">Öncelik: {labels.ticketPriority[priority]}</span>
                      <span className="rounded-full bg-accent px-3 py-1 text-accent-foreground">
                        {getApprovalSummary(selectedTemplate)}
                      </span>
                      {selectedDepartment ? (
                        <span className="rounded-full bg-accent px-3 py-1 text-accent-foreground">{selectedDepartment.name}</span>
                      ) : null}
                      {intakeFields.length > 0 ? (
                        <span className="rounded-full bg-accent px-3 py-1 text-accent-foreground">{intakeFields.length} keşif girdisi</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Button type="submit" size="lg" className="w-full gap-2 lg:w-auto" disabled={isPending}>
                      <PlusCircle className="h-4 w-4" />
                      {isPending ? "Gönderiliyor..." : "Kaydı başlat"}
                    </Button>
                    {state.message ? (
                      <p
                        className={cn(
                          "text-sm",
                          state.status === "success" ? "text-emerald-600" : "text-red-600"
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
    </form>
  );

  if (embedded) {
    return (
      <div id="request" className="space-y-5">
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-xl font-semibold text-foreground">Yeni talep</h2>
              <p className="text-sm text-muted-foreground">Kısa seçimlerle uygun kayıt tipini açın.</p>
            </div>
            {isFlowActive ? (
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={goBack}>
                  Geri
                </Button>
                <Button type="button" variant="ghost" onClick={resetFlow}>
                  Temizle
                </Button>
              </div>
            ) : null}
          </div>
        </div>
        {formContent}
      </div>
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

function StepTitle({ step, title }: { step: string; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
        {step}
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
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
}: {
  index: number;
  label: string;
  active: boolean;
  complete: boolean;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <motion.button
      type="button"
      layout
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-55",
        active
          ? "border-primary/30 bg-primary/10 text-primary"
          : complete
            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
            : "border-border/70 bg-background text-muted-foreground"
      )}
    >
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-background/80 text-[11px]">
        {complete ? <Check className="h-3 w-3" /> : index}
      </span>
      <span>{label}</span>
      {active ? <ChevronRight className="h-3.5 w-3.5" /> : null}
    </motion.button>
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
