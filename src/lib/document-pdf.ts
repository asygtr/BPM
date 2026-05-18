import { readFile } from "node:fs/promises";
import path from "node:path";
import { ManagedDocumentLetterheadType, type ManagedDocument } from "@prisma/client";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { readFieldSchemaJson, readFieldValuesJson, readRowsJson, readTableSchemaJson } from "@/lib/managed-documents";
import { getManagedDocumentTemplateByKey, systemLetterheadOptions } from "@/lib/document-templates";

const PAGE_MARGIN_X = 56;
const PAGE_MARGIN_BOTTOM = 56;
const CONTENT_START_Y_OFFSET = 150;
const BODY_FONT_SIZE = 11;
const LABEL_FONT_SIZE = 9;
const TITLE_FONT_SIZE = 18;
const LINE_GAP = 15;
const SECTION_GAP = 18;
const TABLE_ROW_HEIGHT = 22;
const DEFAULT_PAGE_SIZE: [number, number] = [595.28, 841.89];
const PLACED_SECTION_GAP = 12;
const REGULAR_FONT_PATH = path.join(process.cwd(), "public", "fonts", "Sansation_Regular.ttf");
const BOLD_FONT_PATH = path.join(process.cwd(), "public", "fonts", "Sansation_Bold.ttf");

let cachedFontBytesPromise: Promise<{ regular: Uint8Array; bold: Uint8Array }> | null = null;

async function loadEmbeddedFonts() {
  if (!cachedFontBytesPromise) {
    cachedFontBytesPromise = Promise.all([readFile(REGULAR_FONT_PATH), readFile(BOLD_FONT_PATH)]).then(([regular, bold]) => ({
      regular: new Uint8Array(regular),
      bold: new Uint8Array(bold),
    }));
  }

  return cachedFontBytesPromise;
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number) {
  const normalized = text.replace(/\r/g, "").split("\n");
  const lines: string[] = [];

  for (const paragraph of normalized) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let current = words[0] ?? "";
    for (const word of words.slice(1)) {
      const candidate = `${current} ${word}`;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }

  return lines;
}

function drawWrappedText(params: {
  page: PDFPage;
  text: string;
  x: number;
  y: number;
  maxWidth: number;
  font: PDFFont;
  fontSize: number;
  color?: ReturnType<typeof rgb>;
}) {
  const lines = wrapText(params.text, params.font, params.fontSize, params.maxWidth);
  let currentY = params.y;

  for (const line of lines) {
    params.page.drawText(line, {
      x: params.x,
      y: currentY,
      font: params.font,
      size: params.fontSize,
      color: params.color ?? rgb(0.09, 0.11, 0.16),
    });
    currentY -= params.fontSize + 3;
  }

  return currentY;
}

function drawPlacedField(params: {
  page: PDFPage;
  label: string;
  value: string;
  x: number;
  yFromTop: number;
  width: number;
  regularFont: PDFFont;
  boldFont: PDFFont;
  fontSize: number;
  showLabel: boolean;
}) {
  const baseY = params.page.getHeight() - params.yFromTop;
  let currentY = baseY;

  if (params.showLabel) {
    params.page.drawText(params.label, {
      x: params.x,
      y: currentY,
      font: params.boldFont,
      size: LABEL_FONT_SIZE,
      color: rgb(0.35, 0.4, 0.47),
    });
    currentY -= LINE_GAP;
  }

  return drawWrappedText({
    page: params.page,
    text: params.value,
    x: params.x,
    y: currentY,
    maxWidth: params.width,
    font: params.regularFont,
    fontSize: params.fontSize,
  });
}

function drawSystemLetterhead(page: PDFPage, document: ManagedDocument, boldFont: PDFFont, regularFont: PDFFont) {
  const option = systemLetterheadOptions.find((entry) => entry.key === document.systemLetterheadKey) ?? systemLetterheadOptions[0];
  const pageHeight = page.getHeight();

  page.drawText(option?.label ?? "Kurumsal Antet", {
    x: PAGE_MARGIN_X,
    y: pageHeight - 54,
    font: boldFont,
    size: 20,
    color: rgb(0.08, 0.11, 0.17),
  });

  page.drawText(option?.subtitle ?? "Kurumsal evrak", {
    x: PAGE_MARGIN_X,
    y: pageHeight - 74,
    font: regularFont,
    size: 10,
    color: rgb(0.35, 0.4, 0.47),
  });

  page.drawLine({
    start: { x: PAGE_MARGIN_X, y: pageHeight - 90 },
    end: { x: page.getWidth() - PAGE_MARGIN_X, y: pageHeight - 90 },
    thickness: 1.5,
    color: rgb(0.74, 0.78, 0.84),
  });
}

async function loadCustomLetterheadTemplate(document: ManagedDocument) {
  if (
    document.letterheadType !== ManagedDocumentLetterheadType.CUSTOM_UPLOAD ||
    !document.customLetterheadBytes ||
    document.customLetterheadMimeType !== "application/pdf"
  ) {
    return null;
  }

  return PDFDocument.load(document.customLetterheadBytes);
}

async function createContentPage(params: {
  pdfDoc: PDFDocument;
  document: ManagedDocument;
  customLetterheadTemplate: PDFDocument | null;
  boldFont: PDFFont;
  regularFont: PDFFont;
  pageSize?: { width: number; height: number };
}) {
  if (params.customLetterheadTemplate) {
    const [copiedPage] = await params.pdfDoc.copyPages(params.customLetterheadTemplate, [0]);
    params.pdfDoc.addPage(copiedPage);
    return copiedPage;
  }

  const page = params.pageSize
    ? params.pdfDoc.addPage([params.pageSize.width, params.pageSize.height])
    : params.pdfDoc.addPage(DEFAULT_PAGE_SIZE);

  if (params.document.letterheadType === ManagedDocumentLetterheadType.SYSTEM) {
    drawSystemLetterhead(page, params.document, params.boldFont, params.regularFont);
  }

  return page;
}

async function ensurePageSpace(params: {
  pdfDoc: PDFDocument;
  document: ManagedDocument;
  customLetterheadTemplate: PDFDocument | null;
  currentPage: PDFPage;
  cursorY: number;
  requiredHeight: number;
  boldFont: PDFFont;
  regularFont: PDFFont;
}) {
  if (params.cursorY - params.requiredHeight > PAGE_MARGIN_BOTTOM) {
    return {
      page: params.currentPage,
      cursorY: params.cursorY,
    };
  }

  const nextPage = await createContentPage({
    pdfDoc: params.pdfDoc,
    document: params.document,
    customLetterheadTemplate: params.customLetterheadTemplate,
    boldFont: params.boldFont,
    regularFont: params.regularFont,
    pageSize: params.currentPage.getSize(),
  });

  return {
    page: nextPage,
    cursorY: nextPage.getHeight() - CONTENT_START_Y_OFFSET,
  };
}

export async function buildManagedDocumentPdf(document: ManagedDocument) {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const customLetterheadTemplate = await loadCustomLetterheadTemplate(document);
  const fontBytes = await loadEmbeddedFonts();
  const regularFont = await pdfDoc.embedFont(fontBytes.regular);
  const boldFont = await pdfDoc.embedFont(fontBytes.bold);

  let page = await createContentPage({
    pdfDoc,
    document,
    customLetterheadTemplate,
    boldFont,
    regularFont,
  });

  const fieldSchema = readFieldSchemaJson(document.fieldSchemaJson);
  const fieldValues = readFieldValuesJson(document.fieldValuesJson);
  const tableSchema = readTableSchemaJson(document.tableSchemaJson);
  const tableRows = readRowsJson(document.tableRowsJson).filter((row) =>
    Object.values(row).some((value) => value.trim().length > 0),
  );
  const template = getManagedDocumentTemplateByKey(document.templateKey);
  const placementMap = new Map((template?.fields ?? []).map((field) => [field.key, field.pdfPlacement ?? null]));
  const placedFieldKeys = new Set<string>();

  let cursorY = page.getHeight() - CONTENT_START_Y_OFFSET;
  const contentWidth = page.getWidth() - PAGE_MARGIN_X * 2;

  page.drawText(document.title, {
    x: PAGE_MARGIN_X,
    y: cursorY,
    font: boldFont,
    size: TITLE_FONT_SIZE,
    color: rgb(0.08, 0.11, 0.17),
  });
  cursorY -= 28;

  page.drawText(`Belge No: ${document.documentNo}`, {
    x: PAGE_MARGIN_X,
    y: cursorY,
    font: regularFont,
    size: 9,
    color: rgb(0.35, 0.4, 0.47),
  });
  cursorY -= 24;

  for (const field of fieldSchema) {
    const placement = placementMap.get(field.key);
    const value = fieldValues[field.key]?.trim();

    if (!placement || !value) {
      continue;
    }

    drawPlacedField({
      page,
      label: field.label,
      value,
      x: placement.x,
      yFromTop: placement.y,
      width: placement.width,
      regularFont,
      boldFont,
      fontSize: placement.fontSize ?? BODY_FONT_SIZE,
      showLabel: placement.label ?? false,
    });
    placedFieldKeys.add(field.key);
  }

  for (const field of fieldSchema) {
    const value = fieldValues[field.key]?.trim();
    if (!value || placedFieldKeys.has(field.key)) {
      continue;
    }

    const requiredHeight = 36 + Math.max(1, wrapText(value, regularFont, BODY_FONT_SIZE, contentWidth).length) * (BODY_FONT_SIZE + 3);
    const ensured = await ensurePageSpace({
      pdfDoc,
      document,
      customLetterheadTemplate,
      currentPage: page,
      cursorY,
      requiredHeight,
      boldFont,
      regularFont,
    });
    page = ensured.page;
    cursorY = ensured.cursorY;

    page.drawText(field.label, {
      x: PAGE_MARGIN_X,
      y: cursorY,
      font: boldFont,
      size: LABEL_FONT_SIZE,
      color: rgb(0.35, 0.4, 0.47),
    });
    cursorY -= LINE_GAP;
    cursorY = drawWrappedText({
      page,
      text: value,
      x: PAGE_MARGIN_X,
      y: cursorY,
      maxWidth: contentWidth,
      font: regularFont,
      fontSize: BODY_FONT_SIZE,
    });
    cursorY -= SECTION_GAP;
  }

  if (placedFieldKeys.size > 0) {
    const placedBottom = fieldSchema.reduce((lowestY, field) => {
      const placement = placementMap.get(field.key);
      const value = fieldValues[field.key]?.trim();

      if (!placement || !value) {
        return lowestY;
      }

      const lineCount = wrapText(value, regularFont, placement.fontSize ?? BODY_FONT_SIZE, placement.width).length;
      const labelHeight = (placement.label ?? false) ? LINE_GAP : 0;
      const contentHeight = lineCount * ((placement.fontSize ?? BODY_FONT_SIZE) + 3);
      return Math.max(lowestY, placement.y + labelHeight + contentHeight);
    }, CONTENT_START_Y_OFFSET);

    cursorY = Math.min(cursorY, page.getHeight() - placedBottom - PLACED_SECTION_GAP);
  }

  if (tableSchema.length > 0 && tableRows.length > 0) {
    const columnWidth = contentWidth / tableSchema.length;
    const requiredHeight = 32 + tableRows.length * TABLE_ROW_HEIGHT;
    const ensured = await ensurePageSpace({
      pdfDoc,
      document,
      customLetterheadTemplate,
      currentPage: page,
      cursorY,
      requiredHeight,
      boldFont,
      regularFont,
    });
    page = ensured.page;
    cursorY = ensured.cursorY;

    tableSchema.forEach((column, index) => {
      const cellX = PAGE_MARGIN_X + index * columnWidth;
      page.drawRectangle({
        x: cellX,
        y: cursorY - TABLE_ROW_HEIGHT + 6,
        width: columnWidth,
        height: TABLE_ROW_HEIGHT,
        borderWidth: 0.8,
        borderColor: rgb(0.8, 0.84, 0.9),
        color: rgb(0.97, 0.98, 0.99),
      });
      page.drawText(column.label, {
        x: cellX + 6,
        y: cursorY - 10,
        font: boldFont,
        size: 9,
        color: rgb(0.2, 0.24, 0.3),
      });
    });
    cursorY -= TABLE_ROW_HEIGHT;

    for (const row of tableRows) {
      const rowEnsure = await ensurePageSpace({
        pdfDoc,
        document,
        customLetterheadTemplate,
        currentPage: page,
        cursorY,
        requiredHeight: TABLE_ROW_HEIGHT + 6,
        boldFont,
        regularFont,
      });
      page = rowEnsure.page;
      cursorY = rowEnsure.cursorY;

      tableSchema.forEach((column, index) => {
        const cellX = PAGE_MARGIN_X + index * columnWidth;
        page.drawRectangle({
          x: cellX,
          y: cursorY - TABLE_ROW_HEIGHT + 6,
          width: columnWidth,
          height: TABLE_ROW_HEIGHT,
          borderWidth: 0.8,
          borderColor: rgb(0.85, 0.88, 0.92),
        });
        page.drawText(row[column.key] || "-", {
          x: cellX + 6,
          y: cursorY - 10,
          font: regularFont,
          size: 9,
          color: rgb(0.18, 0.2, 0.24),
        });
      });
      cursorY -= TABLE_ROW_HEIGHT;
    }
  }

  return pdfDoc.save();
}
