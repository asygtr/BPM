"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AssessmentAnswerType, AssessmentStatus, TicketBusinessStatus, TicketRequestModel, TicketStatus } from "@prisma/client";
import { AlertTriangle, ArrowLeft, CheckCircle, ChevronRight, Clock3, FileText, GitBranch, History, ListChecks, UserCheck } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HelpHint } from "@/components/ui/help-hint";
import { TicketProcessPreview } from "@/components/tickets/ticket-process-preview";
import { TicketPriorityBadge, TicketStatusBadge } from "@/components/tickets/ticket-badges";
import { AssessmentResponseForm, TicketApprovalForm, TicketHistoryItem, TicketUnitDelegationForm, TicketOwnershipActions, TicketOperationForm, TicketUpdateForm } from "@/components/tickets/ticket-forms";
import { MotionGroup, MotionItem } from "@/components/motion-system";
import { formatTimelineDate, getTicketEventSummary, getTicketEventTitle } from "@/lib/ticket-timeline";
import type { QueueTicket } from "@/components/tickets/workspace/types";
import { AuditColumn, BpmInboxStrip, BpmSignal, ChecklistCard, MiniProcessMap, SlaRiskBand, SummaryRow, getAssignmentReason, getPrimaryTaskAction, getSmartFormHint, getTaskChecklist, type AuditFilter, type ExecutionCardId } from "@/components/tickets/workspace/task-console-parts";
export function ExecutionTicketDetailPanel({
  ticket,
  basePath,
  showItActions,
  showApprovalActions,
}: {
  ticket: QueueTicket;
  basePath: string;
  showItActions: boolean;
  showApprovalActions: boolean;
}) {
  const approvalFlow = ticket.approvalFlow ?? null;
  const serviceTargets = ticket.serviceTargets ?? [];
  const assessments = ticket.assessments ?? [];
  const childTickets = ticket.childTickets ?? [];
  const attachments = ticket.attachments ?? [];
  const materials = ticket.materials ?? [];
  const intakeEntries = ticket.intakeEntries ?? [];
  const vehicleUsage = ticket.vehicleUsage ?? null;
  const canClaimOwnership = Boolean(ticket.canClaim);
  const canManageOwnership = Boolean(ticket.canRelease || ticket.canAssign);
  const hasOwnershipControls = Boolean(canClaimOwnership || canManageOwnership);
  const hasApprovalFlow = Boolean(approvalFlow);
  const hasServiceTargets = serviceTargets.length > 0;
  const hasAssessments = assessments.length > 0;
  const hasChildTickets = childTickets.length > 0;
  const hasAttachments = attachments.length > 0;
  const hasIntakeEntries = intakeEntries.length > 0;
  const canShowApprovalForm = showApprovalActions && ticket.canApprove !== false;
  const canShowDelegationForm = Boolean(ticket.canDelegate && ticket.availableUnits?.length);
  const canShowOperationForm = showItActions && ticket.canOperate !== false;
  const delegationExplanation = getDelegationExplanation({
    canShowDelegationForm,
    hasChildTickets,
    isChildTicket: Boolean(ticket.parentTicketId),
    canOperate: Boolean(ticket.canOperate),
    isWaitingForChildTickets:
      ticket.businessStatus === TicketBusinessStatus.WAITING_EXTERNAL &&
      childTickets.some((child) => child.status !== TicketStatus.RESOLVED && child.status !== TicketStatus.CLOSED),
    availableUnitCount: ticket.availableUnits?.length ?? 0,
  });
  const approvalExplanation = getApprovalExplanation({
    canShowApprovalForm,
    hasApprovalFlow,
    status: ticket.status,
    requestModel: ticket.requestModel,
  });
  const checklistItems = getTaskChecklist({
    canShowOperationForm,
    canShowApprovalForm,
    canShowDelegationForm,
    hasAttachments,
    hasChildTickets,
    hasUpdates: ticket.updates.length > 0,
    status: ticket.status,
    materialsCount: materials.length,
    vehicleUsageExists: Boolean(vehicleUsage),
  });
  const assignmentReason = getAssignmentReason({
    canShowApprovalForm,
    canShowOperationForm,
    canClaimOwnership,
    targetUnitName: ticket.targetUnitName,
    requestModel: ticket.requestModel,
  });
  const smartFormHint = getSmartFormHint(ticket.issueTemplateRequestClass, ticket.issueTemplate, ticket.issueGroup);
  const primaryAction = getPrimaryTaskAction({
    canShowApprovalForm,
    canShowOperationForm,
    canShowDelegationForm,
    hasChildTickets,
    canClaimOwnership,
    status: ticket.status,
  });
  const cardOrder = React.useMemo(
    () =>
      [
        {
          id: "execution",
          title: "Yürütme",
          summary: canShowOperationForm ? "İşlem, malzeme, araç" : "İşlem yetkisi yok",
        },
        {
          id: "updates",
          title: "Güncellemeler",
          summary: ticket.updates.length > 0 ? `${ticket.updates.length} kayıt` : "Henüz not yok",
        },
        {
          id: "delegation",
          title: "Alt talepler",
          summary: hasChildTickets ? `${childTickets.length} alt talep` : canShowDelegationForm ? "Yeni alt talep aç" : "Alt talep yok",
        },
        {
          id: "flow",
          title: "Akış",
          summary: ticket.timeline?.length ? `${ticket.timeline.length} süreç kaydı` : "Süreç kaydı yok",
        },
        { id: "overview", title: "Bilgiler", summary: ticket.requester },
      ] as const,
    [ticket.requester, ticket.updates.length, hasChildTickets, childTickets.length, canShowDelegationForm, canShowOperationForm, ticket.timeline?.length],
  );
  const [activeCard, setActiveCard] = React.useState<ExecutionCardId>(
    getInitialExecutionCard({
      canShowApprovalForm,
      canShowOperationForm,
      canShowDelegationForm,
      hasChildTickets,
      canClaimOwnership,
      hasUpdates: ticket.updates.length > 0,
    }),
  );
  const [auditFilter, setAuditFilter] = React.useState<AuditFilter>("all");
  const activeCardTitle = cardOrder.find((card) => card.id === activeCard)?.title ?? "-";
  const visibleTimeline = React.useMemo(
    () => (auditFilter === "updates" || auditFilter === "recent" ? [] : ticket.timeline ?? []),
    [auditFilter, ticket.timeline],
  );
  const visibleUpdates = auditFilter === "timeline" || auditFilter === "recent" ? [] : ticket.updates;
  const visibleRecentActivity = auditFilter === "timeline" || auditFilter === "updates" ? [] : ticket.recentActivity;

  return (
    <MotionGroup className="space-y-4">
      <div className="flex items-center gap-3 pt-1">
        <Button asChild variant="outline">
          <Link href={basePath}>
            <ArrowLeft className="h-4 w-4" />
            Kayıt listesine dön
          </Link>
        </Button>
      </div>

      <MotionItem className="surface-1 rounded-[var(--radius-xl)] p-4 md:p-5">
        <div className="hero-panel rounded-[28px] p-5 md:p-6">
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-4">
              <div>
                <p className="text-2xl font-semibold tracking-[-0.02em] text-foreground md:text-3xl">{ticket.title}</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {ticket.requester} tarafından oluşturuldu • {ticket.createdAt}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="border border-border bg-card text-foreground">{ticket.ticketNo}</Badge>
                <TicketStatusBadge status={ticket.status} />
                <TicketPriorityBadge priority={ticket.priority} />
                {ticket.requestModel ? <Badge className="border border-border bg-card text-foreground">{getRequestModelLabel(ticket.requestModel)}</Badge> : null}
                {ticket.businessStatus ? <Badge className="border border-border bg-card text-foreground">{getBusinessStatusLabel(ticket.businessStatus)}</Badge> : null}
                {ticket.targetUnitName ? <Badge className="border border-border bg-card text-foreground">{ticket.targetUnitName}</Badge> : null}
              </div>
              <div className="grid gap-2 md:grid-cols-3">
                <SummaryStat label="Talep grubu" value={ticket.issueGroup} />
                <SummaryStat label="Şablon" value={ticket.issueTemplate} />
                <SummaryStat label="Cihaz / konu" value={ticket.device} />
              </div>
              <div className="grid gap-2 md:grid-cols-4">
                <BpmSignal
                  icon={<UserCheck className="h-4 w-4" />}
                  label="Sahiplik"
                  value={canClaimOwnership ? "Sahiplenilebilir" : canManageOwnership ? "Sahiplendiniz" : "Atama hazır"}
                />
                <BpmSignal icon={<ListChecks className="h-4 w-4" />} label="Ana aksiyon" value={primaryAction.label} />
                <BpmSignal icon={<GitBranch className="h-4 w-4" />} label="Alt iş" value={hasChildTickets ? `${childTickets.length} alt talep` : canShowDelegationForm ? "Açılabilir" : "Yok"} />
                <BpmSignal icon={<History className="h-4 w-4" />} label="Audit" value={`${(ticket.timeline?.length ?? 0) + ticket.updates.length} kayıt`} />
              </div>
              <BpmInboxStrip
                statusLabel={ticket.businessStatus ? getBusinessStatusLabel(ticket.businessStatus) : "Açık"}
                assignmentReason={assignmentReason}
                hasOwnershipActions={canClaimOwnership}
                priority={ticket.priority}
              />
            </div>
            <div className="space-y-3">
              <TicketProcessPreview status={ticket.status} businessStatus={ticket.businessStatus} approvalFlow={approvalFlow} compact />
              <MiniProcessMap status={ticket.status} businessStatus={ticket.businessStatus} />
            </div>
          </div>

          <div className="mt-5 border-t border-border/70 pt-5">
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0">
                <div className="grid gap-2 md:grid-cols-5">
                  {cardOrder.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setActiveCard(card.id)}
                      className={
                        activeCard === card.id
                          ? "focus-ring rounded-2xl border border-primary/25 bg-primary px-3 py-3 text-left text-primary-foreground shadow-[var(--shadow-sm)]"
                          : "focus-ring rounded-2xl border border-border/70 bg-background/80 px-3 py-3 text-left text-foreground transition hover:border-primary/30 hover:bg-[hsl(var(--surface-hover))]"
                      }
                    >
                      <span className="block text-sm font-semibold">{card.title}</span>
                      <span className={activeCard === card.id ? "mt-1 block truncate text-xs text-primary-foreground/80" : "mt-1 block truncate text-xs text-muted-foreground"}>
                        {card.summary}
                      </span>
                    </button>
                  ))}
                </div>

                <Card className="mt-4 border-border/70 bg-background/85 shadow-[var(--shadow-xs)]">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                          Görev yürütme alanı
                          <HelpHint label={primaryAction.description} />
                        </p>
                        <CardTitle className="mt-1 flex items-center gap-2 text-xl">
                          {activeCardTitle}
                          <HelpHint label={`${smartFormHint.title}: ${smartFormHint.description}`} />
                        </CardTitle>
                      </div>
                      <Button type="button" size="sm" className="gap-2" onClick={() => setActiveCard(primaryAction.card)}>
                        <CheckCircle className="h-4 w-4" />
                        {primaryAction.label}
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                {activeCard === "execution" ? (
                  <>
                    {canShowOperationForm ? (
                      <TicketOperationForm
                        ticketId={ticket.id}
                        status={ticket.status}
                        operationOptions={ticket.operationOptions ?? []}
                        materials={materials}
                        vehicleUsage={vehicleUsage}
                        canManageMaterials={ticket.canManageMaterials}
                        canManageVehicleUsage={ticket.canManageVehicleUsage}
                        arventoAvailable={ticket.arventoAvailable}
                        arventoMessage={ticket.arventoMessage}
                        variant="embedded"
                      />
                    ) : (
                      <EmptyExecutionHint title="İşlem yetkisi bekleniyor" message="Bu aşamada işlem formu kullanılamıyor. Görev başka kullanıcıda olabilir, önce sahiplenme gerekebilir veya yalnızca onaycı işlem yapabilir." />
                    )}
                    {hasAttachments ? (
                      <CollapsiblePanel title="Dosya ekleri">
                        <div className="space-y-3">
                          {attachments.map((attachment) => (
                            <div key={attachment.id} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                              <p className="text-sm font-medium text-foreground">{attachment.name}</p>
                              <p className="mt-1 text-xs text-muted-foreground">{attachment.sizeLabel} • {attachment.createdAt}</p>
                              <div className="mt-3">
                                <Button asChild variant="outline" size="sm">
                                  <Link href={`/api/ticket-attachments/${attachment.id}`} target="_blank">
                                    Dosyayı indir
                                  </Link>
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CollapsiblePanel>
                    ) : null}
                  </>
                ) : null}

                {activeCard === "updates" ? (
                  <>
                    <TicketUpdateForm
                      ticketId={ticket.id}
                      title="Yeni görev güncellemesi"
                      description="Görevin ilerleyişini kısa ve net notlarla kaydedin."
                    />
                    <Card className="surface-1 border-border/70">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-lg">Kayıt geçmişi</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {ticket.updates.length === 0 ? (
                          <p className="text-sm text-muted-foreground">Henüz kayıtlı güncelleme yok.</p>
                        ) : (
                          ticket.updates.map((update) => <TicketHistoryItem key={update.id} update={update} />)
                        )}
                      </CardContent>
                    </Card>
                  </>
                ) : null}

                {activeCard === "delegation" ? (
                  <>
                    <div className="rounded-2xl border border-border/60 bg-background/75 p-4">
                      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        Ek talep kuralı
                        <HelpHint label="Ek talep, ana talebi yürüten kişinin başka birimlerden iş veya görüş istemesi için kullanılır. İlk talep sahibi bu ekrandan ek talep açmaz." />
                      </p>
                      <p className="mt-2 text-sm text-muted-foreground">{delegationExplanation}</p>
                    </div>
                    {canShowDelegationForm ? (
                      <TicketUnitDelegationForm
                        ticketId={ticket.id}
                        canDelegate={ticket.canDelegate}
                        availableUnits={ticket.availableUnits}
                      />
                    ) : null}
                    {hasChildTickets ? (
                      <CollapsiblePanel title="Açık ve tamamlanan alt talepler" defaultOpen>
                        <div className="space-y-3">
                          {childTickets.map((childTicket) => (
                            <div key={childTicket.id} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-sm font-medium text-foreground">{childTicket.ticketNo} - {childTicket.title}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {childTicket.unitName ? `${childTicket.unitName} birimi` : "Birim bilgisi yok"}
                                    {childTicket.assigneeName ? ` • Sorumlu: ${childTicket.assigneeName}` : ""}
                                  </p>
                                </div>
                                <TicketStatusBadge status={childTicket.status} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </CollapsiblePanel>
                    ) : (
                      !canShowDelegationForm ? <EmptyExecutionHint message="Bu görev için alt talep akışı bulunmuyor." /> : null
                    )}
                  </>
                ) : null}

                {activeCard === "flow" ? (
                  <>
                    <div className="rounded-2xl border border-border/60 bg-background/75 p-4">
                      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        Yönetici onayı nasıl işler?
                        <HelpHint label="Onay ihtiyacı talep açılırken seçilen şablon ve talep sahibinin onay hattına göre belirlenir. Onay gerekiyorsa görev önce onaycıya düşer, onaydan sonra ilgili birim iş listesine aktarılır." />
                      </p>
                      <p className="mt-2 text-sm text-muted-foreground">{approvalExplanation}</p>
                    </div>
                    {canShowApprovalForm ? (
                      <CollapsiblePanel title="Onay işlemleri" defaultOpen>
                        <TicketApprovalForm ticketId={ticket.id} />
                      </CollapsiblePanel>
                    ) : null}
                    {hasApprovalFlow ? (
                      <CollapsiblePanel title="Onay akışı" defaultOpen>
                        <p className="text-sm font-medium text-foreground">{approvalFlow?.currentLabel}</p>
                        <div className="mt-3 space-y-2">
                          {approvalFlow?.steps.map((step, index) => (
                            <div key={`${step.label}-${step.approverName}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/80 px-3 py-2">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-foreground">{step.label}</p>
                                <p className="text-xs text-muted-foreground">{step.approverName}</p>
                              </div>
                              <Badge className={getApprovalStateBadgeClass(step.state)}>{getApprovalStateLabel(step.state)}</Badge>
                            </div>
                          ))}
                        </div>
                      </CollapsiblePanel>
                    ) : null}
                    {hasServiceTargets ? (
                      <CollapsiblePanel title="Hizmet hedefleri">
                        <div className="grid gap-3 md:grid-cols-2">
                          {serviceTargets.map((target) => (
                            <SummaryStat
                              key={`${target.metricLabel}-${target.hedefTarihiLabel}`}
                              label={target.metricLabel}
                              value={`${target.durumLabel} • ${target.hedefLabel} • ${target.hedefTarihiLabel}`}
                              tone={target.durumTon}
                            />
                          ))}
                        </div>
                      </CollapsiblePanel>
                    ) : null}
                    {hasAssessments ? (
                      <CollapsiblePanel title="Keşif ve değerlendirme">
                        <div className="space-y-4">
                          {assessments.map((assessment) => (
                            <div key={assessment.id} className="rounded-2xl border border-border/60 bg-background/80 px-4 py-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-sm font-medium text-foreground">{assessment.title}</p>
                                  <p className="text-xs text-muted-foreground">{humanizeToken(assessment.assessmentKey)}</p>
                                </div>
                                <Badge className={getAssessmentStatusBadgeClass(assessment.status)}>{getAssessmentStatusLabel(assessment.status)}</Badge>
                              </div>
                              {assessment.answers.length > 0 ? (
                                <div className="mt-3 space-y-2 rounded-xl border border-border/60 bg-card/70 px-3 py-3">
                                  {assessment.answers.map((answer) => (
                                    <div key={answer.id} className="flex flex-col gap-1 border-b border-border/50 pb-2 last:border-b-0 last:pb-0">
                                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                                        {humanizeToken(answer.questionKey)}
                                      </p>
                                      <p className="text-sm text-foreground">{formatAssessmentAnswer(answer)}</p>
                                      {answer.answeredAt ? <p className="text-xs text-muted-foreground">{answer.answeredAt}</p> : null}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="mt-3 text-sm text-muted-foreground">Henüz cevap girilmemiş.</p>
                              )}
                              {assessment.canSubmit ? (
                                <div className="mt-4">
                                  <AssessmentResponseForm assessment={assessment} />
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </CollapsiblePanel>
                    ) : null}
                  </>
                ) : null}

                {activeCard === "overview" ? (
                  <>
                    <div className="rounded-2xl border border-border/60 bg-background/75 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Görev açıklaması</p>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-foreground/90">
                        {ticket.description?.trim() || "Bu kayıt için girilmiş açıklama yok."}
                      </p>
                    </div>
                    {ticket.leaveStatusSummary || ticket.hedefSure ? (
                      <div className="grid gap-3 md:grid-cols-2">
                        {ticket.leaveStatusSummary ? <SummaryStat label="İzin özeti" value={ticket.leaveStatusSummary} /> : null}
                        {ticket.hedefSure ? (
                          <SummaryStat
                            label={ticket.hedefSure.metricLabel ?? "Hedef süre"}
                            value={`${ticket.hedefSure.durumLabel} • ${ticket.hedefSure.hedefLabel} • ${ticket.hedefSure.hedefTarihiLabel}`}
                            tone={ticket.hedefSure.durumTon}
                          />
                        ) : null}
                      </div>
                    ) : null}
                    {ticket.relatedDocuments?.length ? (
                      <CollapsiblePanel title="Bağlı evraklar" defaultOpen>
                        <div className="space-y-3">
                          {ticket.relatedDocuments.map((document) => (
                            <div key={`${document.id}-${document.relationType ?? "link"}`} className="rounded-xl border border-border/60 bg-background/80 px-4 py-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-sm font-medium text-foreground">{document.documentNo}</p>
                                  <p className="text-xs text-muted-foreground">{document.templateLabel}</p>
                                </div>
                                <Badge className="border border-border bg-card text-foreground">{getDocumentRelationLabel(document.relationType ?? "PRIMARY")}</Badge>
                              </div>
                              <p className="mt-2 text-sm text-foreground">{document.title}</p>
                              <div className="mt-3">
                                <Button asChild variant="outline" size="sm">
                                  <Link href={`/documents/${document.id}`} target="_blank">
                                    Evrakı aç
                                  </Link>
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CollapsiblePanel>
                    ) : null}
                    {hasIntakeEntries ? (
                      <CollapsiblePanel title="İlk ihtiyaç girdileri">
                        <div className="grid gap-3 md:grid-cols-2">
                          {intakeEntries.map((entry) => (
                            <div key={entry.key} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{entry.label}</p>
                              <p className="mt-2 text-sm text-foreground">{entry.value}</p>
                            </div>
                          ))}
                        </div>
                      </CollapsiblePanel>
                    ) : null}
                  </>
                ) : null}
                  </CardContent>
                </Card>
              </div>

              <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
                <Card className="border-primary/20 bg-primary/8 shadow-[var(--shadow-xs)]">
                  <CardHeader className="pb-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary/80">Ana işlem</p>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      {primaryAction.label}
                      <HelpHint label={primaryAction.description} side="left" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Button type="button" className="w-full justify-between gap-2" onClick={() => setActiveCard(primaryAction.card)}>
                      {primaryAction.buttonLabel}
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </CardContent>
                </Card>

                <Card className="border-border/70 bg-card/90 shadow-[var(--shadow-xs)]">
                  <CardHeader className="pb-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Görev işlemleri</p>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      Görev kontrolü
                      <HelpHint label="Sahiplenme, listeye geri bırakma, personele yönlendirme ve hedef süre riskleri burada takip edilir." side="left" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <SlaRiskBand hedefSure={ticket.hedefSure} status={ticket.status} />
                    {hasOwnershipControls ? (
                      <TicketOwnershipActions
                        ticketId={ticket.id}
                        canClaim={ticket.canClaim}
                        canRelease={ticket.canRelease}
                        canAssign={ticket.canAssign}
                        assignableMembers={ticket.assignableMembers}
                        ownershipCooldownActive={ticket.ownershipCooldownActive}
                        ownershipCooldownMessage={ticket.ownershipCooldownMessage}
                        variant="embedded"
                      />
                    ) : (
                      <div className="rounded-[var(--radius-lg)] border border-dashed border-border/70 bg-background/70 px-4 py-4 text-sm text-muted-foreground">
                        <p className="flex items-center gap-2 font-medium text-foreground">
                          Görev doğrudan işlem panelinden yürütülür
                          <HelpHint label={assignmentReason} side="left" />
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="border-border/70 bg-card/90 shadow-[var(--shadow-xs)]">
                  <CardHeader className="pb-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Ek talep ve onay</p>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      Yol haritası
                      <HelpHint label="Ek talep ve yönetici onayının ne zaman devreye girdiğini özetler." side="left" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <SummaryRow label="Ek talep" value={canShowDelegationForm ? "Açılabilir" : hasChildTickets ? "Mevcut" : "Bu aşamada yok"} />
                    <p className="rounded-xl border border-border/60 bg-background/80 px-3 py-2.5 text-sm text-muted-foreground">{delegationExplanation}</p>
                    <Button type="button" variant={canShowDelegationForm ? "default" : "outline"} className="w-full justify-between gap-2" onClick={() => setActiveCard("delegation")}>
                      Ek talep alanına git
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                    <SummaryRow label="Onay yolu" value={hasApprovalFlow || canShowApprovalForm ? "Tanımlı" : "Bu kayıt için yok"} />
                    <p className="rounded-xl border border-border/60 bg-background/80 px-3 py-2.5 text-sm text-muted-foreground">{approvalExplanation}</p>
                    <Button type="button" variant="outline" className="w-full justify-between gap-2" onClick={() => setActiveCard("flow")}>
                      Onay alanına git
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </CardContent>
                </Card>

                <Card className="border-border/70 bg-card/90 shadow-[var(--shadow-xs)]">
                  <CardHeader className="pb-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">İş kaydı</p>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      İş bilgisi
                      <HelpHint label="Bu bölüm görev kimliğini, hedef birimi, aktif çalışma alanını ve iş akışı modelini özetler." side="left" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <SummaryRow label="Kayıt no" value={ticket.ticketNo} />
                    <SummaryRow label="Talep sahibi" value={ticket.requester} />
                    <SummaryRow label="Hedef birim" value={ticket.targetUnitName ?? "-"} />
                    <SummaryRow label="Aktif alan" value={activeCardTitle} />
                    <SummaryRow label="Model" value={ticket.requestModel ? getRequestModelLabel(ticket.requestModel) : "Klasik akış"} />
                    {ticket.hedefSure ? (
                      <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                          {ticket.hedefSure.metricLabel ?? "Hedef süre"}
                        </p>
                        <p className="mt-1 text-sm font-medium text-foreground">
                          {ticket.hedefSure.durumLabel} • {ticket.hedefSure.hedefLabel}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">{ticket.hedefSure.hedefTarihiLabel}</p>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <Card className="border-border/70 bg-card/90 shadow-[var(--shadow-xs)]">
                  <CardHeader className="pb-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Kapanış öncesi kontrol</p>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      Kapanış kontrolü
                      <HelpHint label="Kapatma, çözüm veya karar öncesinde eksik kalabilecek temel kayıtları hızlıca kontrol eder." side="left" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {checklistItems.map((item) => (
                      <div key={item.label} className="flex items-start gap-2 rounded-xl border border-border/60 bg-background/80 px-3 py-2.5">
                        <span className={item.done ? "mt-0.5 text-emerald-700" : "mt-0.5 text-amber-700"}>
                          {item.done ? <CheckCircle className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                            {item.label}
                            <HelpHint label={item.description} side="left" />
                          </span>
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card className="border-border/70 bg-card/90 shadow-[var(--shadow-xs)]">
                  <CardHeader className="pb-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Hızlı geçiş</p>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      Kısayollar
                      <HelpHint label="Ana çalışma panelleri arasında sayfadan kopmadan hızlı geçiş sağlar." side="left" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-2">
                    {cardOrder.map((card) => (
                      <Button
                        key={card.id}
                        type="button"
                        variant={activeCard === card.id ? "default" : "outline"}
                        size="sm"
                        className="justify-between gap-2"
                        onClick={() => setActiveCard(card.id)}
                      >
                        {card.title}
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    ))}
                  </CardContent>
                </Card>
              </aside>
            </div>
          </div>
        </div>
      </MotionItem>

      <MotionItem className="sticky bottom-3 z-20 xl:hidden">
        <Card className="border-primary/20 bg-card/95 shadow-[var(--shadow-md)] backdrop-blur">
          <CardContent className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Sıradaki aksiyon</p>
              <p className="truncate text-sm font-medium text-foreground">{primaryAction.label}</p>
            </div>
            <Button type="button" size="sm" className="shrink-0 gap-2" onClick={() => setActiveCard(primaryAction.card)}>
              Aç
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </CardContent>
        </Card>
      </MotionItem>

      <MotionGroup className="space-y-4">
        <MotionItem>
          <Card className="surface-1 border-border/70">
            <CardHeader className="space-y-3 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Denetim geçmişi</p>
                  <CardTitle className="text-lg">Süreç geçmişi</CardTitle>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { value: "all", label: "Tümü" },
                    { value: "timeline", label: "Süreç" },
                    { value: "updates", label: "Notlar" },
                    { value: "recent", label: "Son hareket" },
                  ].map((filter) => (
                    <Button
                      key={filter.value}
                      type="button"
                      size="sm"
                      variant={auditFilter === filter.value ? "default" : "outline"}
                      onClick={() => setAuditFilter(filter.value as AuditFilter)}
                    >
                      {filter.label}
                    </Button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 xl:grid-cols-2">
              <AuditColumn title="Süreç zaman çizelgesi" icon={<GitBranch className="h-4 w-4" />}>
                {visibleTimeline.length ? (
                  visibleTimeline.map((event, index) => (
                    <div key={`${event.type}-${event.createdAt}-${index}`} className="interactive-panel motion-card rounded-2xl border border-border/70 bg-background/80 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium text-foreground">{getTicketEventTitle(event)}</p>
                        <p className="text-xs text-muted-foreground">{formatTimelineDate(event.createdAt)}</p>
                      </div>
                      <p className="mt-2 text-sm text-foreground">{getTicketEventSummary(event)}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{event.actorName ?? "Sistem"}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">Bu filtrede süreç hareketi yok.</p>
                )}
              </AuditColumn>

              <AuditColumn title="Notlar ve son hareketler" icon={<FileText className="h-4 w-4" />}>
                {visibleUpdates.length ? visibleUpdates.map((update) => <TicketHistoryItem key={update.id} update={update} />) : null}
                {visibleRecentActivity.length
                  ? visibleRecentActivity.map((activity) => (
                      <div key={activity.id} className="interactive-panel motion-card rounded-2xl border border-border/70 bg-background/80 px-4 py-3">
                        <p className="text-sm font-medium text-foreground">{activity.note}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{activity.actorName} • {activity.createdAt}</p>
                      </div>
                    ))
                  : null}
                {!visibleUpdates.length && !visibleRecentActivity.length ? (
                  <p className="text-sm text-muted-foreground">Bu filtrede not veya son hareket yok.</p>
                ) : null}
              </AuditColumn>
            </CardContent>
          </Card>
        </MotionItem>
      </MotionGroup>
    </MotionGroup>
  );
}

function getInitialExecutionCard({
  canShowApprovalForm,
  canShowOperationForm,
  canShowDelegationForm,
  hasChildTickets,
  canClaimOwnership,
  hasUpdates,
}: {
  canShowApprovalForm: boolean;
  canShowOperationForm: boolean;
  canShowDelegationForm: boolean;
  hasChildTickets: boolean;
  canClaimOwnership: boolean;
  hasUpdates: boolean;
}): ExecutionCardId {
  if (canShowApprovalForm) return "flow";
  if (canShowOperationForm) return "execution";
  if (canShowDelegationForm || hasChildTickets) return "delegation";
  if (hasUpdates || canClaimOwnership) return "updates";
  return "overview";
}

function EmptyExecutionHint({ message, title = "Bilgi" }: { message: string; title?: string }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-dashed border-border/70 bg-background/70 px-4 py-5 text-sm text-muted-foreground">
      <p className="font-medium text-foreground">{title}</p>
      <p className="mt-1">{message}</p>
    </div>
  );
}

function getDocumentRelationLabel(value: string) {
  return (
    {
      PRIMARY: "Ana evrak",
      ATTACHMENT: "Ek evrak",
      GENERATED: "Üretilen evrak",
    }[value] ?? value
  );
}

function getApprovalStateLabel(state: "tamamlandi" | "sirada" | "bekliyor") {
  if (state === "tamamlandi") return "Tamamlandı";
  if (state === "sirada") return "Sırada";
  return "Bekliyor";
}

function CollapsiblePanel({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const panelId = React.useId();

  return (
    <Card className="surface-1 border-border/70">
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
        <CardTitle className="text-lg">{title}</CardTitle>
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={open ? `${title} bölümünü daralt` : `${title} bölümünü genişlet`}
          className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-background/80 text-muted-foreground transition-[background-color,color,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[hsl(var(--surface-hover))] hover:text-foreground"
        >
          <motion.span
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="inline-flex"
          >
            <ArrowLeft className="h-4 w-4 rotate-[-90deg]" />
          </motion.span>
        </button>
      </CardHeader>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <CardContent className="space-y-3 pt-0">{children}</CardContent>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </Card>
  );
}

function getApprovalStateBadgeClass(state: "tamamlandi" | "sirada" | "bekliyor") {
  if (state === "tamamlandi") {
    return "border border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700/30 dark:bg-emerald-700/20 dark:text-emerald-100";
  }

  if (state === "sirada") {
    return "border border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/30 dark:bg-amber-700/20 dark:text-amber-100";
  }

  return "border border-border bg-card text-foreground";
}

function getDelegationExplanation({
  canShowDelegationForm,
  hasChildTickets,
  isChildTicket,
  canOperate,
  isWaitingForChildTickets,
  availableUnitCount,
}: {
  canShowDelegationForm: boolean;
  hasChildTickets: boolean;
  isChildTicket: boolean;
  canOperate: boolean;
  isWaitingForChildTickets: boolean;
  availableUnitCount: number;
}) {
  if (canShowDelegationForm) {
    return "Bu ana talebi yürüten kişi başka birimlerden iş veya görüş istemek için ek talep açabilir. Ek talep gönderilince ana talep, alt işler sonuçlanana kadar bekleme durumuna alınır.";
  }

  if (hasChildTickets) {
    return "Bu talep için daha önce ek talepler açılmış. Ana talep, açık ek talepler tamamlanana kadar takip edilir.";
  }

  if (isChildTicket) {
    return "Bu kayıt zaten bir ek taleptir. Ek talepler tekrar başka ek taleplere bölünmez.";
  }

  if (isWaitingForChildTickets) {
    return "Ana talep şu anda açık ek taleplerden gelecek sonucu bekliyor. Yeni ek talep açmadan önce mevcut ek taleplerin tamamlanması gerekir.";
  }

  if (!canOperate) {
    return "Ek talep açma yetkisi, talebi yürüten kullanıcıya verilir. İlk talep sahibi bu görev ekranından ek talep açmaz.";
  }

  if (availableUnitCount === 0) {
    return "Ek talep açılabilecek farklı birim bulunmadığı için bu aşamada ek talep oluşturulamaz.";
  }

  return "Bu kayıt için ek talep adımı bu aşamada aktif değil.";
}

function getApprovalExplanation({
  canShowApprovalForm,
  hasApprovalFlow,
  status,
  requestModel,
}: {
  canShowApprovalForm: boolean;
  hasApprovalFlow: boolean;
  status: TicketStatus;
  requestModel?: TicketRequestModel | null;
}) {
  if (canShowApprovalForm) {
    return "Bu görev doğrudan sizin onayınızı bekliyor. Onay veya red kararı Onay alanından verilir.";
  }

  if (hasApprovalFlow) {
    return "Bu talep için onay yolu tanımlı. Talep açıldığında önce onaycıya düşer; onay tamamlanınca ilgili birimin iş listesine veya atanmış kullanıcıya aktarılır.";
  }

  if (status === TicketStatus.ON_APPROVAL) {
    return "Talep onay aşamasında. Kararı verecek kullanıcı onay hattındaki sıradaki yöneticidir.";
  }

  if (requestModel === TicketRequestModel.DYNAMIC) {
    return "Bu talep dinamik iş akışıyla ilerliyor. Onay adımı, tanımlı iş akışı kuralı varsa otomatik oluşur.";
  }

  return "Bu kayıt için görünür bir yönetici onayı adımı yok. Onay gerekip gerekmediği talep şablonundaki onay ayarından ve talep sahibinin onay hattından belirlenir.";
}

function SummaryStat({
  label,
  value,
  tone = "normal",
}: {
  label: string;
  value: string;
  tone?: "normal" | "uyari" | "kritik" | "tamam";
}) {
  const toneClass =
    tone === "kritik"
      ? "text-rose-800 dark:text-rose-200"
      : tone === "uyari"
        ? "text-amber-800 dark:text-amber-200"
        : tone === "tamam"
          ? "text-emerald-800 dark:text-emerald-200"
          : "text-foreground";

  return (
    <div className="motion-card rounded-2xl border border-border/70 bg-card/75 px-4 py-4 shadow-[var(--shadow-xs)]">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className={`mt-2 text-sm font-medium ${toneClass}`}>{value}</p>
    </div>
  );
}

function getRequestModelLabel(requestModel: TicketRequestModel) {
  if (requestModel === TicketRequestModel.DYNAMIC) {
    return "Dinamik iş akışı";
  }

  return "Klasik akış";
}

function getBusinessStatusLabel(status: TicketBusinessStatus) {
  if (status === TicketBusinessStatus.IN_DISCOVERY) return "Keşif aşamasında";
  if (status === TicketBusinessStatus.IN_EXECUTION) return "Operasyon yürütülüyor";
  if (status === TicketBusinessStatus.WAITING_EXTERNAL) return "Diğer birimlerden bilgi bekleniyor";
  if (status === TicketBusinessStatus.COMPLETED) return "Tamamlandı";
  if (status === TicketBusinessStatus.CANCELLED) return "İptal edildi";
  return "Açık";
}

function getAssessmentStatusLabel(status: AssessmentStatus) {
  if (status === AssessmentStatus.COMPLETED) return "Tamamlandı";
  if (status === AssessmentStatus.IN_PROGRESS) return "Devam ediyor";
  if (status === AssessmentStatus.CANCELLED) return "İptal";
  return "Bekliyor";
}

function getAssessmentStatusBadgeClass(status: AssessmentStatus) {
  if (status === AssessmentStatus.COMPLETED) {
    return "border border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700/30 dark:bg-emerald-700/20 dark:text-emerald-100";
  }

  if (status === AssessmentStatus.IN_PROGRESS) {
    return "border border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/30 dark:bg-amber-700/20 dark:text-amber-100";
  }

  if (status === AssessmentStatus.CANCELLED) {
    return "border border-rose-300 bg-rose-100 text-rose-900 dark:border-rose-700/30 dark:bg-rose-700/20 dark:text-rose-100";
  }

  return "border border-border bg-card text-foreground";
}

function formatAssessmentAnswer(answer: NonNullable<QueueTicket["assessments"]>[number]["answers"][number]) {
  if (answer.answerType === AssessmentAnswerType.BOOLEAN) {
    return answer.valueBoolean ? "Evet" : "Hayır";
  }

  if (answer.answerType === AssessmentAnswerType.NUMBER) {
    return answer.valueNumber ?? "-";
  }

  if (answer.answerType === AssessmentAnswerType.JSON) {
    return answer.valueJson ? JSON.stringify(answer.valueJson) : "-";
  }

  return answer.valueText?.trim() || "-";
}

function humanizeToken(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (letter) => letter.toLocaleUpperCase("tr-TR"));
}
