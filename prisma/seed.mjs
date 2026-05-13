import "dotenv/config";
import prismaPkg from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { randomBytes, scryptSync } from "node:crypto";

const { Pool } = pg;
const { PrismaClient, RequestClass } = prismaPkg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({
  adapter: new PrismaPg(pool),
});

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

const hardwareTemplates = [
  ["pc-acilmiyor", "Bilgisayar acilmiyor"],
  ["pc-yavas", "Bilgisayar yavas calisiyor"],
  ["monitor-sorunu", "Monitor goruntu vermiyor"],
  ["yazici-sorunu", "Yazici calismiyor"],
  ["klavye-mouse", "Klavye veya mouse sorunu"],
  ["ag-baglantisi", "Kablolu veya kablosuz ağ sorunu"],
  ["pc-degisim", "Bilgisayar degisim talebi"],
  ["yeni-ekipman", "Yeni ekipman talebi"],
  ["kirtasiye-talebi", "Kirtasiye ve sarf malzeme talebi"],
  ["evrak-teslim", "Evrak teslim veya imza takibi"],
  ["servis-teslimi", "Kargo, servis veya teslim alimi"],
  ["zimmet-teslim", "Zimmet, ekipman veya demirbas teslimi"],
  ["ofis-tasima", "Ofis ici tasima ve yer degisikligi"],
  ["toplanti-hazirlik", "Toplanti odasi ve etkinlik hazirligi"],
  ["bakim-destek", "Saha bakim veya fiziksel destek gorevi"],
  ["hardware-diger", "Diger fiziksel operasyonlar"],
];

const softwareTemplates = [
  ["outlook", "Outlook sorunu"],
  ["office", "Office uygulamasi sorunu"],
  ["erp", "ERP uygulamasi sorunu"],
  ["vpn", "VPN bağlantısı sorunu"],
  ["yetki", "Yetki veya erisim talebi"],
  ["kurulum", "Program kurulum talebi"],
  ["dosya-erisimi", "Dosya veya klasor erisimi sorunu"],
  ["ek-lisans", "Ek lisans veya abonelik talebi"],
  ["saha-kurulum", "Saha kurulum veya yerinde destek gorevi"],
  ["envanter-guncelleme", "Envanter veya takip görevi"],
  ["banka-isleri", "Banka islemleri ve odeme evraki"],
  ["satin-alma", "Satin alma ve teklif toplama talebi"],
  ["fatura-masraf", "Fatura, masraf veya odeme formu islemi"],
  ["ik-evraki", "IK evraki ve personel sureci talebi"],
  ["seyahat-organizasyon", "Seyahat, rezervasyon ve organizasyon talebi"],
  ["izin-talebi", "İzin talebi"],
  ["raporlama-destek", "Raporlama, veri hazirlama ve listeleme gorevi"],
  ["sozlesme-yazi", "Sozlesme, resmi yazi veya dokuman hazirligi"],
  ["software-diger", "Diger idari ve dijital hizmetler"],
];

async function upsertIssueTemplates(groupId, templates) {
  await Promise.all(
    templates.map(([slug, title], index) =>
      prisma.issueTemplate.upsert({
        where: { slug },
        update: { title, sortOrder: index + 1, groupId },
        create: {
          slug,
          title,
          sortOrder: index + 1,
          groupId,
        },
      })
    )
  );
}

const workflowTemplateMetaBySlug = {
  "pc-acilmiyor": { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  "pc-yavas": { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  "monitor-sorunu": { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  "yazici-sorunu": { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  "klavye-mouse": { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  "ag-baglantisi": { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  "pc-degisim": { requestClass: RequestClass.REQUEST, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "procurement", serviceAreaKey: "technical" },
  "yeni-ekipman": { requestClass: RequestClass.REQUEST, requiresApproval: true, approvalLevels: 2, requestCategoryKey: "procurement", serviceAreaKey: "procurement" },
  "kirtasiye-talebi": { requestClass: RequestClass.REQUEST, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "procurement", serviceAreaKey: "procurement" },
  "evrak-teslim": { requestClass: RequestClass.TASK, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "task", serviceAreaKey: "documents" },
  "servis-teslimi": { requestClass: RequestClass.TASK, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "task", serviceAreaKey: "logistics" },
  "zimmet-teslim": { requestClass: RequestClass.TASK, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "task", serviceAreaKey: "logistics" },
  "ofis-tasima": { requestClass: RequestClass.TASK, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "task", serviceAreaKey: "facilities" },
  "toplanti-hazirlik": { requestClass: RequestClass.TASK, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "task", serviceAreaKey: "facilities" },
  "bakim-destek": { requestClass: RequestClass.TASK, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "task", serviceAreaKey: "facilities" },
  outlook: { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  office: { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  erp: { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  vpn: { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  yetki: { requestClass: RequestClass.REQUEST, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "procurement", serviceAreaKey: "technical" },
  kurulum: { requestClass: RequestClass.TASK, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "task", serviceAreaKey: "technical" },
  "dosya-erisimi": { requestClass: RequestClass.INCIDENT, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "incident", serviceAreaKey: "technical" },
  "ek-lisans": { requestClass: RequestClass.REQUEST, requiresApproval: true, approvalLevels: 2, requestCategoryKey: "procurement", serviceAreaKey: "procurement" },
  "saha-kurulum": { requestClass: RequestClass.TASK, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "task", serviceAreaKey: "technical" },
  "envanter-guncelleme": { requestClass: RequestClass.TASK, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "task", serviceAreaKey: "administrative" },
  "banka-isleri": { requestClass: RequestClass.TASK, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "task", serviceAreaKey: "finance" },
  "satin-alma": { requestClass: RequestClass.REQUEST, requiresApproval: true, approvalLevels: 2, requestCategoryKey: "procurement", serviceAreaKey: "procurement" },
  "fatura-masraf": { requestClass: RequestClass.TASK, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "task", serviceAreaKey: "finance" },
  "ik-evraki": { requestClass: RequestClass.TASK, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "task", serviceAreaKey: "hr" },
  "seyahat-organizasyon": { requestClass: RequestClass.REQUEST, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "procurement", serviceAreaKey: "administrative" },
  "izin-talebi": { requestClass: RequestClass.REQUEST, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "leave", serviceAreaKey: "hr" },
  "raporlama-destek": { requestClass: RequestClass.TASK, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "task", serviceAreaKey: "administrative" },
  "sozlesme-yazi": { requestClass: RequestClass.TASK, requiresApproval: true, approvalLevels: 1, requestCategoryKey: "task", serviceAreaKey: "documents" },
  "hardware-diger": { requestClass: RequestClass.TASK, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "task", serviceAreaKey: "facilities" },
  "software-diger": { requestClass: RequestClass.REQUEST, requiresApproval: false, approvalLevels: 0, requestCategoryKey: "procurement", serviceAreaKey: "administrative" },
};

const defaultOperationTypes = [
  { code: "onsite_completed", label: "Yerinde tamamlandı", allowedNextStatus: "RESOLVED", requiresNote: true, sortOrder: 10 },
  { code: "remote_completed", label: "Uzaktan çözüldü", allowedNextStatus: "RESOLVED", requiresNote: true, sortOrder: 20 },
  { code: "delivery_completed", label: "Teslim / evrak işlemi tamamlandı", allowedNextStatus: "RESOLVED", requiresNote: true, sortOrder: 30 },
  { code: "user_informed", label: "Kullanıcıya bilgi verildi", allowedNextStatus: "IN_PROGRESS", requiresNote: true, sortOrder: 40 },
  { code: "awaiting_external", label: "Dış aksiyon bekleniyor", allowedNextStatus: "WAITING", requiresNote: true, sortOrder: 50 },
  { code: "awaiting_user", label: "Kullanıcı geri dönüşü bekleniyor", allowedNextStatus: "WAITING", requiresNote: true, sortOrder: 60 },
  { code: "reopened_followup", label: "Ek takip için yeniden açıldı", allowedNextStatus: "IN_PROGRESS", requiresNote: false, sortOrder: 70 },
];

async function main() {
  const adminLoginEmail = (process.env.ADMIN_LOGIN_EMAIL ?? "admin@local").toLowerCase();
  const adminLoginPassword = process.env.ADMIN_LOGIN_PASSWORD ?? "admin";

  await prisma.user.upsert({
    where: { email: adminLoginEmail },
    update: {
      fullName: "Sistem Yöneticisi",
      windowsUsername: null,
      passwordHash: hashPassword(adminLoginPassword),
      role: "ADMIN",
      isActive: true,
    },
    create: {
      email: adminLoginEmail,
      fullName: "Sistem Yöneticisi",
      windowsUsername: null,
      passwordHash: hashPassword(adminLoginPassword),
      role: "ADMIN",
      isActive: true,
    },
  });

  // Issue groups
  const hardwareGroup = await prisma.issueGroup.upsert({
    where: { key: "HARDWARE" },
    update: {
      name: "Saha ve Fiziksel Hizmetler",
      description: "Ekipman, teslimat, zimmet ve fiziksel operasyon kaynaklı kayıtlar",
    },
    create: {
      key: "HARDWARE",
      name: "Saha ve Fiziksel Hizmetler",
      description: "Ekipman, teslimat, zimmet ve fiziksel operasyon kaynaklı kayıtlar",
    },
  });

  const softwareGroup = await prisma.issueGroup.upsert({
    where: { key: "SOFTWARE" },
    update: {
      name: "İdari ve Dijital Hizmetler",
      description: "Yazılım, evrak, satın alma ve ofis operasyonu kaynaklı talepler",
    },
    create: {
      key: "SOFTWARE",
      name: "İdari ve Dijital Hizmetler",
      description: "Yazılım, evrak, satın alma ve ofis operasyonu kaynaklı talepler",
    },
  });

  await upsertIssueTemplates(hardwareGroup.id, hardwareTemplates);
  await upsertIssueTemplates(softwareGroup.id, softwareTemplates);

  const defaultAssignee =
    (await prisma.user.findUnique({
      where: { email: process.env.ADMIN_EMAIL?.toLowerCase() ?? "" },
      select: { id: true },
    })) ??
    (await prisma.user.findFirst({
      where: {
        isActive: true,
        OR: [{ role: "ADMIN" }, { role: "UNIT_MANAGER" }],
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    }));

  const allTemplates = await prisma.issueTemplate.findMany();
  await Promise.all(
    allTemplates.map((template) =>
      prisma.issueTemplate.update({
        where: { id: template.id },
        data: {
          ...workflowTemplateMetaBySlug[template.slug],
          defaultAssigneeId: defaultAssignee?.id ?? null,
        },
      })
    )
  );

  await Promise.all(
    defaultOperationTypes.map((operationType) =>
      prisma.operationType.upsert({
        where: { code: operationType.code },
        update: operationType,
        create: operationType,
      })
    )
  );

  const latestTicket = await prisma.ticket.findFirst({
    select: { ticketNo: true },
    orderBy: { ticketNo: "desc" },
  });

  const latestIssuedNo = latestTicket?.ticketNo
    ? Number.parseInt(latestTicket.ticketNo.replace("TKT-", ""), 10) || 0
    : 0;

  await prisma.ticketCounter.upsert({
    where: { key: "TICKET" },
    update: { value: latestIssuedNo },
    create: {
      key: "TICKET",
      value: latestIssuedNo,
    },
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
    await pool.end();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    await pool.end();
    process.exit(1);
  });
