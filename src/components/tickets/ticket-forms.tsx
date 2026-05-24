"use client";

import { useActionState, useEffect, useState } from "react";
import { AssessmentAnswerType, AssessmentStatus, MaterialCategory, TicketStatus } from "@prisma/client";
import { CarFront, CheckCircle, PackagePlus, PauseCircle, PlayCircle, PlusCircle, Wrench, XCircle } from "lucide-react";
import {
  addTicketUpdateAction,
  addTicketUpdateFormAction,
  addTicketMaterialAction,
  assignUnitQueueTicketFormAction,
  deleteTicketByRequesterFormAction,
  claimUnitQueueTicketAction,
  delegateTicketToUnitsAction,
  deleteTicketMaterialAction,
  deleteTicketUpdateAction,
  approveTicketFormAction,
  saveTicketVehicleUsageAction,
  rejectTicketFormAction,
  releaseUnitQueueTicketAction,
  submitAssessmentAnswersAction,
  type TicketActionState,
  updateTicketUpdateAction,
  updateTicketStatusByItFormAction,
  withdrawTicketByRequesterFormAction,
} from "@/app/actions/tickets";
import type { TicketOperationOption } from "@/lib/ticket-operation-options";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAppShell } from "@/components/app-shell";

const initialActionState: TicketActionState = { status: "idle" };

type AssessmentQuestionConfig = {
  key: string;
  label?: string;
  type?: "boolean" | "text" | "textarea" | "number" | "select" | "json";
  placeholder?: string;
  required?: boolean;
  options?: Array<{
    label: string;
    value: string;
  }>;
};

type AssessmentAnswerView = {
  id: string;
  questionKey: string;
  answerType: AssessmentAnswerType;
  valueBoolean?: boolean | null;
  valueText?: string | null;
  valueNumber?: string | null;
  valueJson?: unknown;
  answeredAt?: string | null;
};

type AssessmentView = {
  id: string;
  assessmentKey: string;
  title: string;
  status: AssessmentStatus;
  canSubmit?: boolean;
  configJson?: unknown;
  answers: AssessmentAnswerView[];
};

type TicketMaterialView = {
  id: string;
  name: string;
  category: MaterialCategory;
  quantity: string;
  unit: string;
  note?: string | null;
  addedByName: string;
  createdAt: string;
};

type TicketVehicleUsageView = {
  id: string;
  vehicleUsed: boolean;
  arventoNode?: string | null;
  arventoVehicleLabel?: string | null;
  usageDate?: string | null;
  entryAt?: string | null;
  exitAt?: string | null;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
};

type ArventoVehicle = {
  node: string;
  label: string;
};

export function TicketApprovalForm({ ticketId }: { ticketId: string }) {
  return (
    <Card className="surface-1 border-border/70 shadow-[var(--shadow-sm)]">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Onay işlemi</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-2">
        <form action={approveTicketFormAction} className="interactive-panel rounded-[var(--radius-lg)] border border-emerald-700/12 bg-emerald-700/10 p-5">
          <input type="hidden" name="ticketId" value={ticketId} />
          <p className="text-sm font-medium text-foreground">Talebi onayla</p>
          <p className="mt-1 text-sm text-muted-foreground">Kayıt bir sonraki aşamaya geçsin.</p>
          <div className="mt-4 flex justify-end">
            <Button type="submit" variant="success" className="gap-2">
              <CheckCircle className="h-4 w-4" />
              Onayla
            </Button>
          </div>
        </form>

        <form action={rejectTicketFormAction} className="interactive-panel space-y-3 rounded-[var(--radius-lg)] border border-rose-700/12 bg-rose-600/10 p-5">
          <input type="hidden" name="ticketId" value={ticketId} />
          <div>
            <p className="text-sm font-medium text-foreground">Talebi reddet</p>
            <p className="mt-1 text-sm text-muted-foreground">Kısa ve net bir red nedeni yazın.</p>
          </div>
          <Textarea
            name="rejectReason"
            rows={4}
            required
            placeholder="Örn: Bu talep için önce eksik evrak tamamlanmalı."
            className="w-full"
          />
          <div className="flex justify-end">
            <Button variant="destructive" type="submit" className="gap-2">
              <XCircle className="h-4 w-4" />
              Reddet
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function TicketOperationForm({
  ticketId,
  status,
  operationOptions,
  materials = [],
  vehicleUsage = null,
  canManageMaterials = false,
  canManageVehicleUsage = false,
  arventoAvailable = false,
  arventoMessage = null,
  variant = "card",
}: {
  ticketId: string;
  status: TicketStatus;
  operationOptions: TicketOperationOption[];
  materials?: TicketMaterialView[];
  vehicleUsage?: TicketVehicleUsageView | null;
  canManageMaterials?: boolean;
  canManageVehicleUsage?: boolean;
  arventoAvailable?: boolean;
  arventoMessage?: string | null;
  variant?: "card" | "embedded";
}) {
  const canTakeInProgress =
    status === "APPROVED" || status === "NEW" || status === "WAITING";
  const canWait = status === "APPROVED" || status === "NEW" || status === "IN_PROGRESS";
  const canResolve = status === "IN_PROGRESS" || status === "WAITING";
  const canClose = status === "RESOLVED" || status === "WAITING" || status === "IN_PROGRESS";
  const showWorklogTools = status === "IN_PROGRESS" || status === "WAITING";
  const [showVehicleSection, setShowVehicleSection] = useState(Boolean(vehicleUsage));
  const [showMaterialSection, setShowMaterialSection] = useState(materials.length > 0);
  const isEmbedded = variant === "embedded";

  const content = (
    <div className="space-y-4">
      {(canTakeInProgress || showWorklogTools || canClose) ? (
        <div className={isEmbedded ? "rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4 shadow-[var(--shadow-xs)]" : "rounded-[var(--radius-lg)] border border-border/70 bg-[hsl(var(--surface-2))] p-4 shadow-[var(--shadow-xs)]"}>
          <div className="flex flex-wrap gap-2">
            {canTakeInProgress ? (
              <form action={updateTicketStatusByItFormAction}>
                <input type="hidden" name="ticketId" value={ticketId} />
                <Button type="submit" name="nextStatus" value="IN_PROGRESS" variant="default">
                  İşleme al
                </Button>
              </form>
            ) : null}

            {canClose ? (
              <form action={updateTicketStatusByItFormAction}>
                <input type="hidden" name="ticketId" value={ticketId} />
                <Button type="submit" name="nextStatus" value="CLOSED" variant="secondary">
                  Talebi kapat
                </Button>
              </form>
            ) : null}
          </div>

          {showWorklogTools ? (
            <div className="mt-4">
              <TicketWorklogComposer ticketId={ticketId} canWait={canWait} canResolve={canResolve} operationOptions={operationOptions} />
            </div>
          ) : null}
        </div>
      ) : null}

      {showWorklogTools ? (
        <div className="rounded-[var(--radius-lg)] border border-border/70 bg-background/60 p-4 shadow-[var(--shadow-xs)]">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={showVehicleSection ? "default" : "outline"}
              className="gap-2"
              onClick={() => setShowVehicleSection((current) => !current)}
            >
              <CarFront className="h-4 w-4" />
              Araç kullanımı
            </Button>
            <Button
              type="button"
              variant={showMaterialSection ? "default" : "outline"}
              className="gap-2"
              onClick={() => setShowMaterialSection((current) => !current)}
            >
              <PackagePlus className="h-4 w-4" />
              Malzeme ekle
            </Button>
          </div>

          {showVehicleSection ? (
            <div className="mt-4">
              <TicketVehicleUsageSection
                ticketId={ticketId}
                vehicleUsage={vehicleUsage}
                canManageVehicleUsage={canManageVehicleUsage}
                arventoAvailable={arventoAvailable}
                arventoMessage={arventoMessage}
              />
            </div>
          ) : null}

          {showMaterialSection ? (
            <div className="mt-4">
              <TicketMaterialForm
                ticketId={ticketId}
                materials={materials}
                canManageMaterials={canManageMaterials}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  if (isEmbedded) {
    return content;
  }

  return (
    <Card className="surface-1 border-border/70 shadow-[var(--shadow-sm)]">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">İşlem akışı</CardTitle>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}

export function TicketOwnershipActions({
  ticketId,
  canClaim,
  canRelease,
  canAssign,
  ownershipCooldownActive,
  ownershipCooldownMessage,
  variant = "card",
  assignableMembers = [],
}: {
  ticketId: string;
  canClaim?: boolean;
  canRelease?: boolean;
  canAssign?: boolean;
  ownershipCooldownActive?: boolean;
  ownershipCooldownMessage?: string | null;
  variant?: "card" | "embedded";
  assignableMembers?: Array<{ id: string; fullName: string }>;
}) {
  const [claimState, claimAction] = useActionState(claimUnitQueueTicketAction, initialActionState);
  const [releaseState, releaseAction] = useActionState(releaseUnitQueueTicketAction, initialActionState);

  if (!canClaim && !canRelease && !canAssign) {
    return null;
  }
  const ownershipActionMessage = claimState.status !== "idle" ? claimState : releaseState;
  const isEmbedded = variant === "embedded";

  const content = (
    <div className={isEmbedded ? "space-y-3" : "grid gap-4 xl:grid-cols-2"}>
      <div className={isEmbedded ? "rounded-[var(--radius-lg)] border border-border/70 bg-card/80 p-4 shadow-[var(--shadow-xs)]" : ""}>
        <div className="space-y-3">
          {!isEmbedded ? (
            <div>
              <p className="text-lg font-semibold text-foreground">İş sahipliği</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Sahiplenme ve listeye geri bırakma işlemlerini buradan yönetin.
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {canClaim ? (
              <form action={claimAction}>
                <input type="hidden" name="ticketId" value={ticketId} />
                <Button type="submit" disabled={ownershipCooldownActive}>
                  Sahiplen
                </Button>
              </form>
            ) : null}

            {canRelease ? (
              <form action={releaseAction}>
                <input type="hidden" name="ticketId" value={ticketId} />
                <Button type="submit" variant="outline" disabled={ownershipCooldownActive}>
                  Listeye geri bırak
                </Button>
              </form>
            ) : null}
          </div>

          {ownershipCooldownMessage ? (
            <p className="text-sm text-amber-700 dark:text-amber-300">{ownershipCooldownMessage}</p>
          ) : null}

          <FormStateMessage state={ownershipActionMessage} />
        </div>
      </div>

      {canAssign && assignableMembers.length > 0 ? (
        <form action={assignUnitQueueTicketFormAction} className={isEmbedded ? "rounded-[var(--radius-lg)] border border-border/70 bg-card/80 p-4 shadow-[var(--shadow-xs)]" : "interactive-panel rounded-[var(--radius-lg)] border border-border/70 bg-[hsl(var(--surface-2))] p-5"}>
          <input type="hidden" name="ticketId" value={ticketId} />
          <div className="space-y-3">
            {!isEmbedded ? (
              <div>
                <p className="text-lg font-semibold text-foreground">Personele yönlendir</p>
                <p className="mt-1 text-sm text-muted-foreground">Bu kaydı doğrudan ilgili personelin çalışma listesine aktarın.</p>
              </div>
            ) : null}
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <Select name="assigneeId" defaultValue="" className="min-w-0 flex-1">
                <option value="" disabled>Personel seçin</option>
                {assignableMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName}
                  </option>
                ))}
              </Select>
              <Button type="submit">Yönlendir</Button>
            </div>
          </div>
        </form>
      ) : null}
    </div>
  );

  if (isEmbedded) {
    return content;
  }

  return (
    <Card className="surface-1 border-border/70 shadow-[var(--shadow-sm)]">
      <CardContent className="pt-6">{content}</CardContent>
    </Card>
  );
}

export function TicketUnitDelegationForm({
  ticketId,
  canDelegate,
  availableUnits = [],
}: {
  ticketId: string;
  canDelegate?: boolean;
  availableUnits?: Array<{ id: string; name: string }>;
}) {
  const [state, action] = useActionState(delegateTicketToUnitsAction, initialActionState);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [draftUnitId, setDraftUnitId] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const [entries, setEntries] = useState<Array<{ unitId: string; note: string }>>([]);
  const [builderError, setBuilderError] = useState("");

  useEffect(() => {
    if (state.status === "success") {
      queueMicrotask(() => {
        setBuilderOpen(false);
        setDraftUnitId("");
        setDraftNote("");
        setEntries([]);
        setBuilderError("");
      });
    }
  }, [state.status]);

  if (!canDelegate || availableUnits.length === 0) {
    return null;
  }

  const selectedUnitIds = new Set(entries.map((entry) => entry.unitId));
  const selectableUnits = availableUnits.filter((unit) => !selectedUnitIds.has(unit.id) || unit.id === draftUnitId);

  function handleSaveDraft() {
    const unitId = draftUnitId.trim();
    const note = draftNote.trim();

    if (!unitId) {
      setBuilderError("Alt talep için önce birim seçin.");
      return;
    }

    if (!note) {
      setBuilderError("Seçilen birim için açıklama girin.");
      return;
    }

    if (entries.some((entry) => entry.unitId === unitId)) {
      setBuilderError("Aynı birim için ikinci kez alt talep eklenemez.");
      return;
    }

    setEntries((current) => [...current, { unitId, note }]);
    setDraftUnitId("");
    setDraftNote("");
    setBuilderError("");
  }

  function handleRemoveEntry(unitId: string) {
    setEntries((current) => current.filter((entry) => entry.unitId !== unitId));
    setBuilderError("");
  }

  return (
    <Card className="surface-1 border-border/70 shadow-[var(--shadow-sm)]">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-lg">Alt talep yönetimi</CardTitle>
          <Button type="button" variant="soft" size="sm" className="gap-2" onClick={() => setBuilderOpen((current) => !current)}>
            {builderOpen ? <XCircle className="h-4 w-4" /> : <PlusCircle className="h-4 w-4" />}
            {builderOpen ? "İptal et" : "Alt talep oluştur"}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!builderOpen ? (
          <p className="text-sm text-muted-foreground">
            İhtiyaç duyduğunuz birimler için ayrı alt talepler hazırlayıp tek seferde ilgili kuyruklara gönderebilirsiniz.
          </p>
        ) : null}

        {builderOpen ? (
        <form action={action} className="space-y-4">
          <input type="hidden" name="ticketId" value={ticketId} />
          <div className="space-y-4 rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4 shadow-[var(--shadow-xs)]">
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">Yeni alt talep</p>
              <p className="text-sm text-muted-foreground">Birim seçin, yapılacak işi açıklayın ve kaydederek listeye ekleyin.</p>
            </div>
            <div className="grid gap-3 lg:grid-cols-[240px_minmax(0,1fr)]">
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Birim</label>
                <Select value={draftUnitId} onChange={(event) => {
                  setDraftUnitId(event.target.value);
                  setBuilderError("");
                }}>
                  <option value="">Birim seçin</option>
                  {selectableUnits.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Açıklama</label>
                <Textarea
                  value={draftNote}
                  onChange={(event) => {
                    setDraftNote(event.target.value);
                    setBuilderError("");
                  }}
                  rows={4}
                  placeholder="Bu birimin yapması gereken işi, beklenen çıktısını ve varsa kritik bilgileri yazın."
                  className="w-full"
                />
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={handleSaveDraft}>
                Kaydet
              </Button>
            </div>
            {builderError ? <p className="text-sm text-rose-600">{builderError}</p> : null}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-foreground">Hazırlanan alt talepler</p>
              <span className="text-xs text-muted-foreground">{entries.length} birim eklendi</span>
            </div>
            {entries.length === 0 ? (
              <div className="rounded-[var(--radius-lg)] border border-dashed border-border/70 bg-background/60 px-4 py-5 text-sm text-muted-foreground">
                Henüz kaydedilmiş alt talep yok. Birim seçip açıklama yazarak listeye ekleyin.
              </div>
            ) : (
              <div className="space-y-3">
                {entries.map((entry) => {
                  const unit = availableUnits.find((item) => item.id === entry.unitId);
                  return (
                    <div key={entry.unitId} className="rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4 shadow-[var(--shadow-xs)]">
                      <input type="hidden" name="delegateUnitIds" value={entry.unitId} />
                      <input type="hidden" name="delegationNotes" value={entry.note} />
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-2">
                          <p className="text-sm font-medium text-foreground">{unit?.name ?? "Seçilen birim"}</p>
                          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{entry.note}</p>
                        </div>
                        <Button type="button" variant="outline" onClick={() => handleRemoveEntry(entry.unitId)}>
                          Kaldır
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="success" disabled={entries.length === 0}>Alt talepleri gönder</Button>
          </div>
          <FormStateMessage state={state} />
        </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

function TicketWorklogComposer({
  ticketId,
  canWait,
  canResolve,
  operationOptions,
}: {
  ticketId: string;
  canWait: boolean;
  canResolve: boolean;
  operationOptions: TicketOperationOption[];
}) {
  const [updateState, updateAction] = useActionState(addTicketUpdateAction, initialActionState);
  const [operationType, setOperationType] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [selectedIntent, setSelectedIntent] = useState<"update" | "waiting" | "resolve" | null>(null);
  const trimmedNote = actionNote.trim();
  const canSubmit = Boolean(selectedIntent && operationType && trimmedNote);

  useEffect(() => {
    if (updateState.status === "success") {
      queueMicrotask(() => {
        setOperationType("");
        setActionNote("");
        setSelectedIntent(null);
      });
    }
  }, [updateState.status]);

  const selectedIntentLabel =
    selectedIntent === "waiting"
      ? "Beklemeye al"
      : selectedIntent === "resolve"
        ? "Tamamlandı olarak işaretle"
        : "Güncelleme ekle";
  const selectedIntentDescription =
    selectedIntent === "waiting"
      ? "Bu işi dış bağımlılık, kullanıcı dönüşü veya parça bekleme gibi sebeplerle duraklatın."
      : selectedIntent === "resolve"
        ? "İş bittiğinde çözüm özetini girip kaydı kapanış öncesi tamamlandı durumuna taşıyın."
        : "Yapılan işi not düşüp kaydın aktif çalışmasını görünür kılın.";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <IntentButton
          active={selectedIntent === "update"}
          disabled={false}
          icon={<Wrench className="h-4 w-4" />}
          title="Güncelleme ekle"
          description=""
          onClick={() => setSelectedIntent("update")}
        />
        <IntentButton
          active={selectedIntent === "waiting"}
          disabled={!canWait}
          icon={<PauseCircle className="h-4 w-4" />}
          title="Beklemeye al"
          description=""
          onClick={() => setSelectedIntent("waiting")}
        />
        <IntentButton
          active={selectedIntent === "resolve"}
          disabled={!canResolve}
          icon={<CheckCircle className="h-4 w-4" />}
          title="Tamamla"
          description=""
          onClick={() => setSelectedIntent("resolve")}
        />
      </div>

      {selectedIntent ? (
        <div className="rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4 shadow-[var(--shadow-xs)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-foreground">{selectedIntentLabel}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {selectedIntentDescription}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSelectedIntent(null);
                setOperationType("");
                setActionNote("");
              }}
            >
              Kapat
            </Button>
          </div>

          <div className="mt-4">
            <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              İşlem tipi
            </label>
            <Select name="operationType" value={operationType} onChange={(event) => setOperationType(event.target.value)} className="mt-2">
              <option value="">İşlem seçin</option>
              {operationOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>

          {operationType ? (
            <div className="mt-4">
              <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {selectedIntent === "resolve" ? "Çözüm özeti" : selectedIntent === "waiting" ? "Bekleme nedeni ve notu" : "Çalışma notu"}
              </label>
              <Textarea
                name="actionNote"
                rows={5}
                value={actionNote}
                onChange={(event) => setActionNote(event.target.value)}
                placeholder={
                  selectedIntent === "resolve"
                    ? "Örn: Yazıcı sürücüsü yeniden kuruldu, test baskısı alındı ve kullanıcıdan onay alındı."
                    : selectedIntent === "waiting"
                      ? "Örn: Kullanıcıdan teyit bekleniyor, tedarik biriminden parça dönüşü bekleniyor."
                      : "Örn: Kullanıcı ile görüşüldü, uzak bağlantı kuruldu, ayarlar düzeltildi ve sonraki adım planlandı."
                }
                className="mt-2 w-full"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {selectedIntent === "update" ? (
        <form action={updateAction} className="flex justify-end">
          <input type="hidden" name="ticketId" value={ticketId} />
          <input type="hidden" name="operationType" value={operationType} />
          <input type="hidden" name="note" value={actionNote} />
          <input type="hidden" name="visibility" value="internal" />
          <Button type="submit" variant="default" className="gap-2" disabled={!canSubmit}>
            <PlayCircle className="h-4 w-4" />
            Güncellemeyi kaydet
          </Button>
        </form>
      ) : null}

      {selectedIntent === "waiting" ? (
        <form action={updateTicketStatusByItFormAction} className="flex justify-end">
          <input type="hidden" name="ticketId" value={ticketId} />
          <input type="hidden" name="nextStatus" value="WAITING" />
          <input type="hidden" name="operationType" value={operationType} />
          <input type="hidden" name="actionNote" value={actionNote} />
          <Button type="submit" variant="secondary" className="gap-2" disabled={!canSubmit || !canWait}>
            <PauseCircle className="h-4 w-4" />
            Beklemeye al
          </Button>
        </form>
      ) : null}

      {selectedIntent === "resolve" ? (
        <form action={updateTicketStatusByItFormAction} className="flex justify-end">
          <input type="hidden" name="ticketId" value={ticketId} />
          <input type="hidden" name="nextStatus" value="RESOLVED" />
          <input type="hidden" name="operationType" value={operationType} />
          <input type="hidden" name="actionNote" value={actionNote} />
          <Button type="submit" variant="success" className="gap-2" disabled={!canSubmit || !canResolve}>
            <CheckCircle className="h-4 w-4" />
            Tamamlandı olarak işaretle
          </Button>
        </form>
      ) : null}

      <FormStateMessage state={updateState} />
    </div>
  );
}

function TicketVehicleUsageSection({
  ticketId,
  vehicleUsage,
  canManageVehicleUsage,
  arventoAvailable,
  arventoMessage,
}: {
  ticketId: string;
  vehicleUsage?: TicketVehicleUsageView | null;
  canManageVehicleUsage: boolean;
  arventoAvailable: boolean;
  arventoMessage?: string | null;
}) {
  const [state, action] = useActionState(saveTicketVehicleUsageAction, initialActionState);
  const [vehicles, setVehicles] = useState<ArventoVehicle[]>([]);
  const [loadingVehicles, setLoadingVehicles] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [vehicleUsed, setVehicleUsed] = useState(Boolean(vehicleUsage?.vehicleUsed));
  const [selectedNode, setSelectedNode] = useState(vehicleUsage?.arventoNode ?? "");
  const [entryAt, setEntryAt] = useState(vehicleUsage?.entryAt ?? "");
  const [exitAt, setExitAt] = useState(vehicleUsage?.exitAt ?? "");
  const [note, setNote] = useState(vehicleUsage?.note ?? "");

  const selectedVehicle = vehicles.find((vehicle) => vehicle.node === selectedNode);

  useEffect(() => {
    if (!canManageVehicleUsage || !arventoAvailable) {
      return;
    }

    let cancelled = false;
    setLoadingVehicles(true);
    setFetchError(null);

    fetch("/api/arvento/vehicles")
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.message || "Arvento araç listesi alınamadı.");
        }

        return payload as { available?: boolean; message?: string; vehicles?: ArventoVehicle[] };
      })
      .then((payload) => {
        if (!cancelled) {
          if (payload.available === false) {
            setVehicles([]);
            setFetchError(payload.message || "Araç listesi şu anda kullanılamıyor.");
            return;
          }
          setVehicles(payload.vehicles ?? []);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setFetchError(error instanceof Error ? error.message : "Arvento araç listesi alınamadı.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingVehicles(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [arventoAvailable, canManageVehicleUsage]);

  return (
    <Card className="rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-5 shadow-[var(--shadow-xs)]">
      <div className="space-y-4">
        <div>
          <p className="text-sm font-medium text-foreground">Araç kullanımı</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Bu talep için seçilen araç ve kullanım tarihi burada saklanır.
          </p>
        </div>

        {vehicleUsage ? (
          <div className="rounded-[var(--radius-lg)] border border-border/70 bg-card/75 p-4">
            <p className="text-sm font-semibold text-foreground">Mevcut araç kaydı</p>
            <p className="mt-2 text-sm text-foreground">
              Araç kullanıldı: {vehicleUsage.vehicleUsed ? "Evet" : "Hayır"}
            </p>
            {vehicleUsage.arventoVehicleLabel ? (
              <p className="text-sm text-muted-foreground">Araç: {vehicleUsage.arventoVehicleLabel}</p>
            ) : null}
            {vehicleUsage.entryAt ? (
              <p className="text-sm text-muted-foreground">Giriş saati: {vehicleUsage.entryAt}</p>
            ) : null}
            {vehicleUsage.exitAt ? (
              <p className="text-sm text-muted-foreground">Çıkış saati: {vehicleUsage.exitAt}</p>
            ) : null}
            {vehicleUsage.note ? <p className="text-sm text-muted-foreground">Not: {vehicleUsage.note}</p> : null}
          </div>
        ) : (
          <div className="rounded-[var(--radius-lg)] border border-dashed border-border/70 bg-card/60 p-4 text-sm text-muted-foreground">
            Henüz araç kullanım kaydı yok.
          </div>
        )}

        {!arventoAvailable ? (
          <div className="rounded-[var(--radius-lg)] border border-amber-700/15 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
            {arventoMessage ?? "Araç listesi henüz hazır değil."}
          </div>
        ) : null}

        {canManageVehicleUsage ? (
          <form action={action} className="space-y-4">
            <input type="hidden" name="ticketId" value={ticketId} />
            {!arventoAvailable ? (
              <div className="rounded-[var(--radius-lg)] border border-dashed border-border/70 bg-card/60 p-4 text-sm text-muted-foreground">
                Entegrasyon ayarı tamamlanmadan yeni araç kullanımı kaydı açılamaz.
              </div>
            ) : null}
            {arventoAvailable ? (
              <>
                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Araç kullanıldı mı?</label>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="vehicleUsed"
                          value="true"
                          checked={vehicleUsed}
                          onChange={(event) => {
                            setVehicleUsed(event.target.checked);
                            if (event.target.checked && !entryAt) {
                              setEntryAt(new Date().toISOString().slice(0, 16));
                            }
                            if (event.target.checked && !exitAt) {
                              setExitAt(new Date().toISOString().slice(0, 16));
                            }
                          }}
                        />
                        Evet
                      </label>
                    </div>
                  </div>
                  {vehicleUsed ? (
                    <>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Giriş saati ?</label>
                        <Input
                          name="entryAt"
                          type="datetime-local"
                          value={entryAt}
                          onChange={(event) => setEntryAt(event.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">Giriş ve çıkış saatleri seçilen aracın verileriyle uyumlu olmalıdır. 15 dakikaya kadar fark tolere edilir.</p>
                      </div>
                    </>
                  ) : null}
                </div>

                {vehicleUsed ? (
                  <>
                    <div className="grid gap-3 lg:grid-cols-3">
                      <div className="space-y-2 lg:col-span-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Araç seçin</label>
                        <Select
                          name="arventoNode"
                          value={selectedNode}
                          onChange={(event) => setSelectedNode(event.target.value)}
                          disabled={loadingVehicles}
                        >
                          <option value="">Araç seçin</option>
                          {vehicles.map((vehicle) => (
                            <option key={vehicle.node} value={vehicle.node}>
                              {vehicle.label}
                            </option>
                          ))}
                        </Select>
                        {loadingVehicles ? (
                          <p className="text-xs text-muted-foreground">Araç listesi yükleniyor...</p>
                        ) : null}
                        {fetchError ? (
                          <p className="text-xs text-rose-600">{fetchError}</p>
                        ) : null}
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Seçilen araç</label>
                        <Input readOnly value={selectedVehicle ? selectedVehicle.label : "Seçilen araç yok"} />
                      </div>
                    </div>

                    <div className="grid gap-3 lg:grid-cols-2">
                      <div className="space-y-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Çıkış saati ?</label>
                        <Input
                          name="exitAt"
                          type="datetime-local"
                          value={exitAt}
                          onChange={(event) => setExitAt(event.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Açıklama</label>
                        <Textarea
                          name="note"
                          rows={4}
                          value={note}
                          onChange={(event) => setNote(event.target.value)}
                          placeholder="Araç kullanımına ilişkin kısa bir not ekleyin."
                          className="w-full"
                        />
                      </div>
                    </div>
                  </>
                ) : null}

                <input
                  type="hidden"
                  name="arventoVehicleLabel"
                  value={vehicleUsed ? selectedVehicle?.label || vehicleUsage?.arventoVehicleLabel || "" : ""}
                />

                <div className="flex justify-end">
                  <Button type="submit" variant="outline">
                    Araç kullanımını kaydet
                  </Button>
                </div>
              </>
            ) : null}
            <FormStateMessage state={state} />
          </form>
        ) : null}
      </div>
    </Card>
  );
}

function IntentButton({
  active,
  disabled,
  icon,
  title,
  description,
  onClick,
}: {
  active: boolean;
  disabled: boolean;
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={
        active
          ? "rounded-[var(--radius-lg)] border border-primary/30 bg-primary/10 px-4 py-3 text-left shadow-[var(--shadow-xs)]"
          : "rounded-[var(--radius-lg)] border border-border/70 bg-background/70 px-4 py-3 text-left shadow-[var(--shadow-xs)]"
      }
    >
      <div className="flex items-center gap-3">
        <div className={active ? "text-primary" : "text-muted-foreground"}>{icon}</div>
        <div>
          <p className="text-sm font-medium text-foreground">{title}</p>
          {disabled ? <p className="mt-1 text-sm text-muted-foreground">Bu adım şu an uygun değil.</p> : null}
          {!disabled && description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
        </div>
      </div>
    </button>
  );
}

function TicketMaterialForm({
  ticketId,
  materials,
  canManageMaterials,
}: {
  ticketId: string;
  materials: TicketMaterialView[];
  canManageMaterials: boolean;
}) {
  const [state, action] = useActionState(addTicketMaterialAction, initialActionState);
  const [deleteState, deleteAction] = useActionState(deleteTicketMaterialAction, initialActionState);
  const materialState = deleteState.status !== "idle" ? deleteState : state;

  return (
    <div className="space-y-4 rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-5 shadow-[var(--shadow-xs)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">Malzeme ve ekipman kullanımı</p>
          <p className="mt-1 text-sm text-muted-foreground">
            İş üzerinde kullanılan sarf ve ekipmanları satır bazında kaydedin.
          </p>
        </div>
      </div>

      {canManageMaterials ? (
        <form action={action} className="grid gap-3 rounded-[var(--radius-lg)] border border-border/70 bg-card/70 p-4 lg:grid-cols-[minmax(0,1.2fr)_170px_140px_140px]">
          <input type="hidden" name="ticketId" value={ticketId} />
          <Input name="name" placeholder="Malzeme adı" />
          <Select name="category" defaultValue={MaterialCategory.CONSUMABLE}>
            <option value={MaterialCategory.CONSUMABLE}>Sarf</option>
            <option value={MaterialCategory.EQUIPMENT}>Ekipman</option>
          </Select>
          <Input name="quantity" type="number" step="0.01" min="0.01" placeholder="Miktar" />
          <Input name="unit" placeholder="Birim" />
          <div className="lg:col-span-4">
            <Textarea name="note" rows={3} placeholder="Opsiyonel açıklama" className="w-full" />
          </div>
          <div className="flex justify-end lg:col-span-4">
            <Button type="submit" variant="outline">Malzeme ekle</Button>
          </div>
          <FormStateMessage state={materialState} />
        </form>
      ) : null}

      {materials.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-dashed border-border/70 bg-card/60 px-4 py-5 text-sm text-muted-foreground">
          Henüz malzeme kaydı eklenmemiş.
        </div>
      ) : (
        <div className="space-y-3">
          {materials.map((material) => (
            <div key={material.id} className="rounded-[var(--radius-lg)] border border-border/70 bg-card/75 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-foreground">{material.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {material.quantity} {material.unit} • {material.category === MaterialCategory.CONSUMABLE ? "Sarf" : "Ekipman"}
                  </p>
                  <p className="text-xs text-muted-foreground">{material.addedByName} • {material.createdAt}</p>
                  {material.note ? <p className="text-sm text-foreground">{material.note}</p> : null}
                </div>
                {canManageMaterials ? (
                  <form action={deleteAction}>
                    <input type="hidden" name="materialId" value={material.id} />
                    <Button type="submit" variant="outline">Sil</Button>
                  </form>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {!canManageMaterials ? <FormStateMessage state={materialState} /> : null}
    </div>
  );
}

export function TicketUpdateForm({
  ticketId,
  defaultVisibility = "internal",
  title = "Yeni güncelleme",
  description,
}: {
  ticketId: string;
  defaultVisibility?: "internal" | "public";
  title?: string;
  description?: string;
}) {
  return (
    <Card className="surface-1 border-border/70 shadow-[var(--shadow-sm)]">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={addTicketUpdateFormAction} className="space-y-4">
          <input type="hidden" name="ticketId" value={ticketId} />
          <div className="rounded-[var(--radius-lg)] border border-border/70 bg-[hsl(var(--surface-2))] p-4 shadow-[var(--shadow-xs)]">
            <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Güncelleme görünürlüğü
            </label>
            <Select
              name="visibility"
              defaultValue={defaultVisibility}
              className="mt-2"
            >
              <option value="internal">İç not</option>
              <option value="public">Kullanıcıya açık bilgi</option>
            </Select>
          </div>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          <div className="rounded-[var(--radius-lg)] border border-border/70 bg-[hsl(var(--surface-2))] p-4 shadow-[var(--shadow-xs)]">
            <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Güncelleme metni
            </label>
            <Textarea
              name="note"
              rows={7}
              required
              placeholder="Örn: Sorun yeniden oluşturuldu, loglar incelendi, bir sonraki adım planlandı."
              className="mt-2 w-full"
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit">Güncelleme ekle</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function RequesterTicketActions({
  ticketId,
  canReopen,
  canWithdraw,
  canDelete,
}: {
  ticketId: string;
  canReopen?: boolean;
  canWithdraw?: boolean;
  canDelete?: boolean;
}) {
  const { requestConfirmation } = useAppShell();

  return (
    <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">İşlemler</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {canWithdraw ? (
          <form action={withdrawTicketByRequesterFormAction} className="rounded-[var(--radius-lg)] border border-amber-700/15 bg-amber-500/10 p-4">
            <input type="hidden" name="ticketId" value={ticketId} />
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">Talebi geri çek</p>
                <p className="mt-1 text-sm text-muted-foreground">Yeni veya onay bekleyen talebi iptal edip süreci durdur.</p>
              </div>
              <Button
                type="submit"
                variant="outline"
                onClick={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget.form;
                  requestConfirmation({
                    title: "Talep geri çekilsin mi?",
                    message: "Talep geri çekildiğinde süreç durdurulur ve kayıt reddedilmiş olarak işaretlenir.",
                    confirmLabel: "Geri çek",
                    onConfirm: () => form && HTMLFormElement.prototype.submit.call(form),
                  });
                }}
              >
                Geri çek
              </Button>
            </div>
          </form>
        ) : null}

        {canDelete ? (
          <form action={deleteTicketByRequesterFormAction} className="rounded-[var(--radius-lg)] border border-rose-700/15 bg-rose-500/10 p-4">
            <input type="hidden" name="ticketId" value={ticketId} />
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">Kaydı tamamen sil</p>
                <p className="mt-1 text-sm text-muted-foreground">Bu işlem yalnızca ilk 8 saat içinde kullanılabilir ve geri alınamaz.</p>
              </div>
              <Button
                type="submit"
                variant="destructive"
                onClick={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget.form;
                  requestConfirmation({
                    title: "Kayıt kalıcı olarak silinsin mi?",
                    message: "Bu işlem geri alınamaz. Talep ve bağlı kayıtlar tamamen kaldırılır.",
                    confirmLabel: "Kalıcı sil",
                    variant: "destructive",
                    onConfirm: () => form && HTMLFormElement.prototype.submit.call(form),
                  });
                }}
              >
                Kalıcı sil
              </Button>
            </div>
          </form>
        ) : null}

        <TicketUpdateForm
          ticketId={ticketId}
          defaultVisibility="public"
          title="Yeni not ekle"
          description="Bu not talep geçmişinde görünür."
        />
      </CardContent>
    </Card>
  );
}

export function AssessmentResponseForm({
  assessment,
}: {
  assessment: AssessmentView;
}) {
  const [state, action] = useActionState(submitAssessmentAnswersAction, initialActionState);

  const questions = getAssessmentQuestions(assessment);
  const answersByKey = new Map(assessment.answers.map((answer) => [answer.questionKey, answer]));

  return (
    <form action={action} className="space-y-4 rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4 shadow-[var(--shadow-xs)]">
      <input type="hidden" name="assessmentId" value={assessment.id} />
      {questions.map((question) => {
        const existingAnswer = answersByKey.get(question.key);
        return (
          <div key={question.key} className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {question.label ?? humanizeAssessmentKey(question.key)}
            </label>
            <AssessmentQuestionInput question={question} answer={existingAnswer} />
          </div>
        );
      })}
      <div className="flex justify-end">
        <Button type="submit" disabled={!assessment.canSubmit}>
          Değerlendirmeyi tamamla
        </Button>
      </div>
      <FormStateMessage state={state} />
    </form>
  );
}

function FormStateMessage({ state }: { state: TicketActionState }) {
  if (state.status === "idle" || !state.message) {
    return null;
  }

  return (
    <p className={state.status === "error" ? "text-sm text-rose-600" : "text-sm text-emerald-700"}>
      {state.message}
    </p>
  );
}

export function TicketHistoryItem({
  update,
}: {
  update: {
    id: string;
    body: string;
    authorName: string;
    createdAt: string;
    isInternal: boolean;
    canManage?: boolean;
  };
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(update.body);
  const [updateState, updateAction] = useActionState(updateTicketUpdateAction, initialActionState);
  const [deleteState, deleteAction] = useActionState(deleteTicketUpdateAction, initialActionState);
  const { requestConfirmation } = useAppShell();

  useEffect(() => {
    if (updateState.status === "success") {
      queueMicrotask(() => {
        setIsEditing(false);
      });
    }
  }, [updateState.status]);

  useEffect(() => {
    queueMicrotask(() => {
      setDraft(update.body);
    });
  }, [update.body]);

  return (
    <div className="interactive-panel rounded-2xl border border-border/70 bg-background/80 px-4 py-4 text-sm shadow-[var(--shadow-xs)]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-foreground">{update.authorName}</span>
        <span className="text-xs text-muted-foreground">{update.createdAt}</span>
        <span className={update.isInternal ? "rounded-full border border-amber-700/12 bg-amber-600/12 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-200" : "rounded-full border border-sky-700/10 bg-sky-600/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-800 dark:text-sky-200"}>
          {update.isInternal ? "İç not" : "Kullanıcıya açık"}
        </span>
      </div>

      {isEditing ? (
        <form action={updateAction} className="mt-3 space-y-3">
          <input type="hidden" name="updateId" value={update.id} />
          <Textarea
            name="note"
            rows={5}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="w-full"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => { setIsEditing(false); setDraft(update.body); }}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!draft.trim()}>
              Kaydet
            </Button>
          </div>
          <FormStateMessage state={updateState} />
        </form>
      ) : (
        <p className="mt-2 whitespace-pre-wrap text-foreground">{update.body}</p>
      )}

      {!isEditing && update.canManage ? (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setIsEditing(true)}>
            Düzenle
          </Button>
          <form
            action={deleteAction}
            onSubmit={(event) => {
              event.preventDefault();
              requestConfirmation({
                title: "Güncelleme silinsin mi?",
                message: "Bu işlem geri alınamaz. Seçilen güncelleme kalıcı olarak silinecek.",
                confirmLabel: "Güncellemeyi sil",
                variant: "destructive",
                onConfirm: () => HTMLFormElement.prototype.submit.call(event.currentTarget),
              });
            }}
          >
            <input type="hidden" name="updateId" value={update.id} />
            <Button type="submit" variant="ghost" size="sm" className="text-rose-600 hover:text-rose-600">
              Sil
            </Button>
          </form>
        </div>
      ) : null}

      {!isEditing ? <FormStateMessage state={deleteState} /> : null}
    </div>
  );
}

function AssessmentQuestionInput({
  question,
  answer,
}: {
  question: AssessmentQuestionConfig;
  answer?: AssessmentAnswerView;
}) {
  const fieldName = `answer:${question.key}`;
  const defaultValue = getAssessmentAnswerValue(answer);

  if (question.type === "boolean") {
    return (
      <Select name={fieldName} defaultValue={defaultValue} required={question.required}>
        <option value="">Seçin</option>
        <option value="true">Gerekli</option>
        <option value="false">Gerekli değil</option>
      </Select>
    );
  }

  if (question.type === "select") {
    return (
      <Select name={fieldName} defaultValue={defaultValue} required={question.required}>
        <option value="">Seçin</option>
        {(question.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  }

  if (question.type === "textarea" || question.type === "json") {
    return (
      <Textarea
        name={fieldName}
        rows={question.type === "json" ? 5 : 4}
        required={question.required}
        defaultValue={defaultValue}
        placeholder={question.placeholder ?? (question.type === "json" ? "{\"key\": \"value\"}" : "")}
        className="w-full"
      />
    );
  }

  if (question.type === "number") {
    return (
      <Input
        type="number"
        step="any"
        name={fieldName}
        required={question.required}
        defaultValue={defaultValue}
        placeholder={question.placeholder}
      />
    );
  }

  return (
    <Input
      type="text"
      name={fieldName}
      required={question.required}
      defaultValue={defaultValue}
      placeholder={question.placeholder}
    />
  );
}

function getAssessmentQuestions(assessment: AssessmentView): AssessmentQuestionConfig[] {
  const config = assessment.configJson;
  if (config && typeof config === "object" && !Array.isArray(config)) {
    const candidate = (config as { questions?: unknown }).questions;
    if (Array.isArray(candidate)) {
      return candidate
        .map((item) => normalizeAssessmentQuestion(item))
        .filter((item): item is AssessmentQuestionConfig => Boolean(item?.key));
    }
  }

  if (assessment.answers.length > 0) {
    return assessment.answers.map((answer) => ({
      key: answer.questionKey,
      label: humanizeAssessmentKey(answer.questionKey),
      type: inferQuestionType(answer.answerType),
    }));
  }

  return [
    {
      key: "summary",
      label: "Değerlendirme sonucu",
      type: "textarea",
      required: true,
      placeholder: "Bu keşif çalışmasının sonucunu özetleyin.",
    },
  ];
}

function normalizeAssessmentQuestion(value: unknown): AssessmentQuestionConfig | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const key = typeof candidate.key === "string" ? candidate.key.trim() : "";
  if (!key) {
    return null;
  }

  const type = typeof candidate.type === "string" ? candidate.type : undefined;
  const options = Array.isArray(candidate.options)
    ? candidate.options
        .map((option) => {
          if (!option || typeof option !== "object" || Array.isArray(option)) {
            return null;
          }

          const normalized = option as Record<string, unknown>;
          if (typeof normalized.value !== "string" || typeof normalized.label !== "string") {
            return null;
          }

          return {
            value: normalized.value,
            label: normalized.label,
          };
        })
        .filter((option): option is { value: string; label: string } => Boolean(option))
    : undefined;

  return {
    key,
    label: typeof candidate.label === "string" ? candidate.label : humanizeAssessmentKey(key),
    type: isAssessmentQuestionType(type) ? type : "text",
    placeholder: typeof candidate.placeholder === "string" ? candidate.placeholder : undefined,
    required: Boolean(candidate.required),
    options,
  };
}

function isAssessmentQuestionType(
  value: string | undefined,
): value is AssessmentQuestionConfig["type"] {
  return value === "boolean" || value === "text" || value === "textarea" || value === "number" || value === "select" || value === "json";
}

function inferQuestionType(answerType: AssessmentAnswerType): AssessmentQuestionConfig["type"] {
  if (answerType === AssessmentAnswerType.BOOLEAN) {
    return "boolean";
  }

  if (answerType === AssessmentAnswerType.NUMBER) {
    return "number";
  }

  if (answerType === AssessmentAnswerType.JSON) {
    return "json";
  }

  return "text";
}

function getAssessmentAnswerValue(answer?: AssessmentAnswerView) {
  if (!answer) {
    return "";
  }

  if (answer.answerType === AssessmentAnswerType.BOOLEAN) {
    return String(Boolean(answer.valueBoolean));
  }

  if (answer.answerType === AssessmentAnswerType.NUMBER) {
    return answer.valueNumber ?? "";
  }

  if (answer.answerType === AssessmentAnswerType.JSON) {
    return answer.valueJson ? JSON.stringify(answer.valueJson, null, 2) : "";
  }

  return answer.valueText ?? "";
}

function humanizeAssessmentKey(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (letter) => letter.toLocaleUpperCase("tr-TR"));
}
