import ExcelJS from "exceljs";
import { UserRole } from "@prisma/client";

export const userImportColumns = [
  { key: "fullName", header: "Ad Soyad", required: true },
  { key: "email", header: "E-posta", required: true },
  { key: "password", header: "Geçici Şifre", required: false },
  { key: "role", header: "Rol", required: true },
  { key: "unitName", header: "Departman", required: false },
  { key: "isActive", header: "Aktif Mi", required: false },
] as const;

export type UserImportColumnKey = (typeof userImportColumns)[number]["key"];

export type UserImportRow = Record<UserImportColumnKey, string> & {
  rowNumber: number;
};

export type UserImportParseResult = {
  rows: UserImportRow[];
  errors: string[];
};

export const userImportRoleLabels: Record<UserRole, string> = {
  USER: "Personel",
  MANAGER: "Müdür",
  UNIT_MANAGER: "Departman Yöneticisi",
  DIRECTOR: "Direktör",
  ADMIN: "Sistem Yöneticisi",
};

export function normalizeImportText(value: unknown) {
  return String(value ?? "").trim();
}

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function normalizeLookup(value: string) {
  return value.trim().toLocaleLowerCase("tr-TR");
}

export function parseImportBoolean(value: string) {
  const normalized = normalizeLookup(value);
  if (!normalized) return true;
  if (["evet", "e", "true", "1", "aktif", "active"].includes(normalized)) return true;
  if (["hayır", "hayir", "h", "false", "0", "pasif", "inactive"].includes(normalized)) return false;
  return null;
}

export function parseImportRole(value: string) {
  const normalized = normalizeLookup(value).replaceAll("ı", "i");

  const aliases: Record<string, UserRole> = {
    user: UserRole.USER,
    personel: UserRole.USER,
    kullanici: UserRole.USER,
    kullanıcı: UserRole.USER,
    manager: UserRole.MANAGER,
    mudur: UserRole.MANAGER,
    müdür: UserRole.MANAGER,
    unit_manager: UserRole.UNIT_MANAGER,
    departman_yoneticisi: UserRole.UNIT_MANAGER,
    departman_yöneticisi: UserRole.UNIT_MANAGER,
    "departman yoneticisi": UserRole.UNIT_MANAGER,
    "departman yöneticisi": UserRole.UNIT_MANAGER,
    director: UserRole.DIRECTOR,
    direktor: UserRole.DIRECTOR,
    direktör: UserRole.DIRECTOR,
    admin: UserRole.ADMIN,
    sistem_yoneticisi: UserRole.ADMIN,
    sistem_yöneticisi: UserRole.ADMIN,
    "sistem yoneticisi": UserRole.ADMIN,
    "sistem yöneticisi": UserRole.ADMIN,
  };

  return aliases[normalized] ?? (Object.values(UserRole).includes(value as UserRole) ? (value as UserRole) : null);
}

export async function buildUserImportTemplateBuffer() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "İş Akış Yönetimi";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Personel");
  sheet.columns = userImportColumns.map((column) => ({
    key: column.key,
    header: column.header,
    width: Math.max(column.header.length + 4, 22),
  }));

  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFE5E7EB" },
  };

  sheet.addRows([
    {
      fullName: "Ayşe Demir",
      email: "ayse.demir@firma.com",
      password: "Temp1234",
      role: "USER",
      unitName: "Finans",
      isActive: "Evet",
    },
    {
      fullName: "Mehmet Yılmaz",
      email: "mehmet.yilmaz@firma.com",
      password: "Temp1234",
      role: "UNIT_MANAGER",
      unitName: "İdari İşler",
      isActive: "Evet",
    },
  ]);

  const notes = workbook.addWorksheet("Açıklama");
  notes.addRows([
    ["Alan", "Açıklama"],
    ["Ad Soyad", "Zorunlu."],
    ["E-posta", "Zorunlu ve benzersizdir. Mevcut kullanıcı varsa güncellenir."],
    ["Geçici Şifre", "Yeni kullanıcı için zorunludur. Mevcut kullanıcıda boşsa eski şifre korunur."],
    ["Rol", "USER, MANAGER, UNIT_MANAGER, DIRECTOR veya ADMIN."],
    ["Departman", "Sistemde önceden tanımlı departman adı olmalı."],
    ["Aktif Mi", "Evet/Hayır. Boşsa Evet kabul edilir."],
  ]);
  notes.getRow(1).font = { bold: true };
  notes.columns = [{ width: 28 }, { width: 90 }];

  return workbook.xlsx.writeBuffer();
}

export async function parseUserImportWorkbook(buffer: ArrayBuffer): Promise<UserImportParseResult> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet("Personel") ?? workbook.worksheets[0];

  if (!sheet) {
    return { rows: [], errors: ["Excel dosyasında okunabilir sayfa bulunamadı."] };
  }

  const rows: UserImportRow[] = [];
  const errors: string[] = [];

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const values = userImportColumns.reduce((acc, column, index) => {
      acc[column.key] = normalizeImportText(row.getCell(index + 1).text || row.getCell(index + 1).value);
      return acc;
    }, {} as Record<UserImportColumnKey, string>);

    const hasAnyValue = Object.values(values).some(Boolean);
    if (!hasAnyValue) return;

    for (const column of userImportColumns) {
      if (column.required && !values[column.key]) {
        errors.push(`Satır ${rowNumber}: ${column.header} zorunlu.`);
      }
    }

    rows.push({ ...values, rowNumber });
  });

  return { rows, errors };
}
