import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import * as XLSX from "xlsx";
import { HttpError } from "../../errors/http-error.js";

const MAX_WORKBOOK_BYTES = 2 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 2_000;
const MAX_ENTRY_UNCOMPRESSED_BYTES = 8 * 1024 * 1024;
const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const MAX_WORKSHEETS = 20;
const MAX_ROWS_PER_WORKSHEET = 2_000;
const MAX_COLUMNS_PER_WORKSHEET = 200;
const MAX_TOTAL_CELLS = 500_000;
const MAX_PREVIEW_ROWS = 1_000;

export interface PreviewCell {
  value: string | number | boolean | null;
  formula?: string;
}

export interface CatalogImportPreviewRow {
  sourceSheet: string;
  sourceRow: number;
  sourceBlock?: string;
  candidateSku: string | null;
  sourceName: string;
  sourceCells: Record<string, PreviewCell>;
  existingProductName: string | null;
  duplicateInFile: boolean;
  possibleCodeAlias: boolean;
  warnings: string[];
}

export interface CatalogImportPreview {
  fileName: string;
  sha256: string;
  previewedAt: string;
  sourceSheets: string[];
  ignoredSheets: string[];
  rows: CatalogImportPreviewRow[];
  summary: {
    rows: number;
    rowsWithCandidateSku: number;
    missingSku: number;
    duplicateSkuGroups: number;
    possibleAliasGroups: number;
    matchesExistingProducts: number;
    rowsNeedingMapping: number;
  };
}

type ExistingProduct = { sku: string; name: string };
type Candidate = Omit<
  CatalogImportPreviewRow,
  "existingProductName" | "duplicateInFile" | "possibleCodeAlias"
>;
type Sheet = Record<string, unknown> & {
  "!ref"?: string;
  "!merges"?: Array<{
    s: { r: number; c: number };
    e: { r: number; c: number };
  }>;
};
type SheetCell = { v?: unknown; f?: unknown; w?: unknown; t?: unknown };

const previewSheetNames = ["INVETARIO", "Hoja1", "Hoja2", "Hoja3"] as const;
const safeCodePattern = /^[\p{L}\d][\p{L}\d._/-]{0,63}$/u;

function rejectWorkbook(message: string): never {
  throw new HttpError(400, "INVALID_WORKBOOK", message);
}

function zipEntryName(bytes: Buffer, offset: number, length: number): string {
  return bytes.subarray(offset, offset + length).toString("utf8");
}

function columnIndex(letters: string): number {
  let value = 0;
  for (const letter of letters) value = value * 26 + letter.charCodeAt(0) - 64;
  return value - 1;
}

function inspectXmlEntry(name: string, contents: Buffer): void {
  if (!name.endsWith(".xml") && !name.endsWith(".rels")) return;
  const xml = contents.toString("utf8");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    rejectWorkbook("El libro contiene declaraciones XML no permitidas.");
  }
  if (name.startsWith("xl/worksheets/") && name.endsWith(".xml")) {
    let mergedArea = 0;
    for (const match of xml.matchAll(/<mergeCell\b[^>]*\bref="([^"]+)"/g)) {
      const range = match[1].match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
      if (!range)
        rejectWorkbook("Una hoja contiene un rango combinado no válido.");
      const [, startColumn, startRow, endColumn, endRow] = range;
      const width = columnIndex(endColumn) - columnIndex(startColumn) + 1;
      const height = Number(endRow) - Number(startRow) + 1;
      if (
        width < 1 ||
        height < 1 ||
        width > 200 ||
        height > MAX_ROWS_PER_WORKSHEET
      ) {
        rejectWorkbook(
          "Una hoja contiene rangos combinados fuera de los límites permitidos.",
        );
      }
      mergedArea += width * height;
      if (mergedArea > MAX_TOTAL_CELLS) {
        rejectWorkbook("Una hoja contiene demasiadas celdas combinadas.");
      }
    }
  }
}

function inspectXlsxArchive(buffer: Uint8Array): void {
  const bytes = Buffer.from(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength,
  );
  const minimumEndRecordSize = 22;
  const maxCommentLength = 65_535;
  const searchStart = Math.max(
    0,
    bytes.length - minimumEndRecordSize - maxCommentLength,
  );
  let endRecord = -1;
  for (
    let offset = bytes.length - minimumEndRecordSize;
    offset >= searchStart;
    offset -= 1
  ) {
    if (bytes.readUInt32LE(offset) === 0x06054b50) {
      endRecord = offset;
      break;
    }
  }
  if (endRecord < 0)
    rejectWorkbook("El archivo no contiene un directorio ZIP válido.");

  const diskNumber = bytes.readUInt16LE(endRecord + 4);
  const directoryDisk = bytes.readUInt16LE(endRecord + 6);
  const entriesOnDisk = bytes.readUInt16LE(endRecord + 8);
  const entryCount = bytes.readUInt16LE(endRecord + 10);
  const centralSize = bytes.readUInt32LE(endRecord + 12);
  const centralOffset = bytes.readUInt32LE(endRecord + 16);
  const commentLength = bytes.readUInt16LE(endRecord + 20);
  if (
    diskNumber !== 0 ||
    directoryDisk !== 0 ||
    entriesOnDisk !== entryCount ||
    entryCount === 0xffff ||
    centralSize === 0xffffffff ||
    centralOffset === 0xffffffff ||
    entryCount > MAX_ARCHIVE_ENTRIES ||
    endRecord + minimumEndRecordSize + commentLength > bytes.length ||
    centralOffset + centralSize > endRecord
  ) {
    rejectWorkbook(
      "El libro ZIP usa una estructura no permitida o excede los límites.",
    );
  }

  let offset = centralOffset;
  let totalUncompressed = 0;
  const names = new Set<string>();
  for (let index = 0; index < entryCount; index += 1) {
    if (
      offset + 46 > bytes.length ||
      bytes.readUInt32LE(offset) !== 0x02014b50
    ) {
      rejectWorkbook("El directorio ZIP del libro está dañado.");
    }
    const flags = bytes.readUInt16LE(offset + 8);
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const uncompressedSize = bytes.readUInt32LE(offset + 24);
    const filenameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const entryCommentLength = bytes.readUInt16LE(offset + 32);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const filenameOffset = offset + 46;
    const nextEntryOffset =
      filenameOffset + filenameLength + extraLength + entryCommentLength;
    if (
      nextEntryOffset > bytes.length ||
      localOffset + 30 > bytes.length ||
      (flags & 1) !== 0 ||
      (method !== 0 && method !== 8) ||
      uncompressedSize > MAX_ENTRY_UNCOMPRESSED_BYTES ||
      compressedSize > bytes.length ||
      localOffset + 30 > centralOffset ||
      (uncompressedSize > 0 && compressedSize === 0) ||
      (compressedSize > 0 && uncompressedSize / compressedSize > 250)
    ) {
      rejectWorkbook(
        "El libro contiene una entrada ZIP cifrada, comprimida de forma no compatible o demasiado grande.",
      );
    }
    const name = zipEntryName(bytes, filenameOffset, filenameLength);
    if (!name || names.has(name))
      rejectWorkbook("El libro contiene rutas ZIP vacías o duplicadas.");
    names.add(name);

    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataOffset + compressedSize;
    if (
      bytes.readUInt32LE(localOffset) !== 0x04034b50 ||
      dataOffset > centralOffset ||
      dataEnd > centralOffset
    ) {
      rejectWorkbook("El libro contiene una entrada ZIP dañada.");
    }

    let contents: Buffer;
    try {
      const compressed = bytes.subarray(dataOffset, dataEnd);
      contents =
        method === 0
          ? Buffer.from(compressed)
          : inflateRawSync(compressed, {
              maxOutputLength: MAX_ENTRY_UNCOMPRESSED_BYTES,
            });
    } catch {
      rejectWorkbook(
        "Una entrada ZIP del libro no se pudo descomprimir dentro de los límites.",
      );
    }
    if (contents.byteLength !== uncompressedSize) {
      rejectWorkbook("Una entrada ZIP no coincide con el tamaño declarado.");
    }
    totalUncompressed += contents.byteLength;
    if (totalUncompressed > MAX_ARCHIVE_UNCOMPRESSED_BYTES) {
      rejectWorkbook(
        "El libro excede el tamaño máximo descomprimido permitido.",
      );
    }
    inspectXmlEntry(name, contents);
    offset = nextEntryOffset;
  }
  if (offset !== centralOffset + centralSize) {
    rejectWorkbook("El directorio ZIP del libro no coincide con sus entradas.");
  }
}

function normalizeValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if ("text" in record && typeof record.text === "string") return record.text;
    if ("richText" in record && Array.isArray(record.richText)) {
      return record.richText
        .map((part) =>
          part && typeof part === "object" && "text" in part
            ? String((part as { text: unknown }).text)
            : "",
        )
        .join("");
    }
  }
  return String(value);
}

function sheetCell(sheet: Sheet, address: string): SheetCell | undefined {
  const value = sheet[address];
  return value && typeof value === "object" ? (value as SheetCell) : undefined;
}

function cellAddress(rowNumber: number, columnNumber: number): string {
  return XLSX.utils.encode_cell({ r: rowNumber - 1, c: columnNumber - 1 });
}

function previewCell(sheet: Sheet, address: string): PreviewCell {
  const cell = sheetCell(sheet, address);
  const value = normalizeValue(cell?.v);
  const formula = typeof cell?.f === "string" ? cell.f : undefined;
  return formula ? { value, formula } : { value };
}

function cellText(
  sheet: Sheet,
  rowNumber: number,
  columnNumber: number,
): string {
  const cell = previewCell(sheet, cellAddress(rowNumber, columnNumber));
  return typeof cell.value === "string" || typeof cell.value === "number"
    ? String(cell.value).trim()
    : "";
}

function candidateSku(value: string): string | null {
  const cleaned = value.trim();
  return safeCodePattern.test(cleaned)
    ? cleaned.toLocaleUpperCase("es-MX")
    : null;
}

function sourceCells(
  sheet: Sheet,
  rowNumber: number,
  columns: readonly number[],
): Record<string, PreviewCell> {
  const cells: Record<string, PreviewCell> = {};
  for (const column of columns) {
    const address = cellAddress(rowNumber, column);
    const source = previewCell(sheet, address);
    if (source.value !== null || source.formula) cells[address] = source;
  }
  return cells;
}

function hasSourceValue(cells: Record<string, PreviewCell>): boolean {
  return Object.values(cells).some(
    (cell) => cell.value !== null || cell.formula,
  );
}

function makeCandidate(
  sheetName: string,
  sheet: Sheet,
  rowNumber: number,
  name: string,
  code: string,
  columns: readonly number[],
  warnings: string[],
  sourceBlock?: string,
): Candidate {
  const sku = candidateSku(code);
  if (!sku) warnings.push("No se detectó un SKU inequívoco en esta fila.");
  warnings.push("Falta mapear categoría, unidad y modalidad de seguimiento.");
  warnings.push(
    "Los precios de origen se muestran como referencia; no se asigna precio de venta.",
  );
  const candidate: Candidate = {
    sourceSheet: sheetName,
    sourceRow: rowNumber,
    candidateSku: sku,
    sourceName: name.trim(),
    sourceCells: sourceCells(sheet, rowNumber, columns),
    warnings,
  };
  if (sourceBlock) candidate.sourceBlock = sourceBlock;
  return candidate;
}

function getSheetRowCount(sheet: Sheet): number {
  if (!sheet["!ref"]) return 0;
  return XLSX.utils.decode_range(sheet["!ref"]).e.r + 1;
}

function readInventorySheet(sheetName: string, sheet: Sheet): Candidate[] {
  const candidates: Candidate[] = [];
  for (
    let rowNumber = 6;
    rowNumber <= getSheetRowCount(sheet);
    rowNumber += 1
  ) {
    const name = cellText(sheet, rowNumber, 1);
    if (!name) continue;
    const cells = sourceCells(sheet, rowNumber, [1, 2, 3, 4]);
    if (!hasSourceValue(cells)) continue;
    candidates.push(
      makeCandidate(
        sheetName,
        sheet,
        rowNumber,
        name,
        name,
        [1, 2, 3, 4],
        ["El nombre y el modelo provienen de la misma celda de origen."],
      ),
    );
  }
  return candidates;
}

function readPriceListsSheet(sheetName: string, sheet: Sheet): Candidate[] {
  const candidates: Candidate[] = [];
  const leftBrand = cellText(sheet, 1, 1) || undefined;
  const rightBrand = cellText(sheet, 1, 5) || undefined;
  for (
    let rowNumber = 2;
    rowNumber <= getSheetRowCount(sheet);
    rowNumber += 1
  ) {
    const leftName = cellText(sheet, rowNumber, 1);
    if (leftName) {
      candidates.push(
        makeCandidate(
          sheetName,
          sheet,
          rowNumber,
          leftName,
          leftName,
          [1, 2, 3],
          [
            "La hoja contiene más de una referencia de precio; debe elegirse cuál representa el precio de venta.",
          ],
          leftBrand,
        ),
      );
    }
    const rightName = cellText(sheet, rowNumber, 5);
    if (rightName) {
      candidates.push(
        makeCandidate(
          sheetName,
          sheet,
          rowNumber,
          rightName,
          rightName,
          [5, 6, 7],
          [
            "La hoja contiene más de una referencia de precio; debe elegirse cuál representa el precio de venta.",
          ],
          rightBrand,
        ),
      );
    }
  }
  return candidates;
}

function readFiltersSheet(sheetName: string, sheet: Sheet): Candidate[] {
  const candidates: Candidate[] = [];
  for (
    let rowNumber = 2;
    rowNumber <= getSheetRowCount(sheet);
    rowNumber += 1
  ) {
    const name = cellText(sheet, rowNumber, 1);
    if (!name) continue;
    candidates.push(
      makeCandidate(
        sheetName,
        sheet,
        rowNumber,
        name,
        name,
        [1, 2, 3, 4, 5, 6, 7],
        [
          "La hoja no declara una columna SKU separada del nombre del producto.",
        ],
      ),
    );
  }
  return candidates;
}

function readBatteryInventorySheet(
  sheetName: string,
  sheet: Sheet,
): Candidate[] {
  const candidates: Candidate[] = [];
  let brand = cellText(sheet, 1, 1) || undefined;
  for (
    let rowNumber = 2;
    rowNumber <= getSheetRowCount(sheet);
    rowNumber += 1
  ) {
    const name = cellText(sheet, rowNumber, 1);
    if (!name) continue;
    if (name.toLocaleUpperCase("es-MX") === "AMERICA") {
      brand = name;
      continue;
    }
    const cells = sourceCells(sheet, rowNumber, [1, 2, 3, 4, 5]);
    if (!hasSourceValue(cells)) continue;
    const warnings: string[] = [];
    const hasPriceOrFormula = [2, 3, 4].some((column) => {
      const cell = sheetCell(sheet, cellAddress(rowNumber, column));
      return cell?.v !== null && cell?.v !== undefined;
    });
    const quantity = sheetCell(sheet, cellAddress(rowNumber, 5))?.v;
    if (!hasPriceOrFormula && !(typeof quantity === "number" && quantity > 0)) {
      warnings.push(
        "La fila podría ser un encabezado de sección o un producto sin precio y sin existencia.",
      );
    }
    candidates.push(
      makeCandidate(
        sheetName,
        sheet,
        rowNumber,
        name,
        name,
        [1, 2, 3, 4, 5],
        warnings,
        brand,
      ),
    );
  }
  return candidates;
}

function normalizedAlias(sku: string): string {
  return sku.toLocaleUpperCase("es-MX").replace(/[\s._/-]+/g, "");
}

export async function createCatalogImportPreview(
  buffer: Uint8Array,
  fileName: string,
): Promise<CatalogImportPreview> {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_WORKBOOK_BYTES) {
    throw new HttpError(
      413,
      "FILE_TOO_LARGE",
      "El archivo debe pesar máximo 2 MiB.",
    );
  }
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new HttpError(
      400,
      "INVALID_WORKBOOK",
      "El archivo no parece ser un libro XLSX válido.",
    );
  }
  inspectXlsxArchive(buffer);

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(Buffer.from(buffer), {
      type: "buffer",
      cellFormula: true,
      cellDates: true,
      cellHTML: false,
      cellStyles: false,
      WTF: false,
    });
  } catch {
    throw new HttpError(
      400,
      "INVALID_WORKBOOK",
      "No se pudo leer el archivo XLSX.",
    );
  }

  if (workbook.SheetNames.length > MAX_WORKSHEETS) {
    throw new HttpError(
      400,
      "INVALID_WORKBOOK",
      "El libro excede el máximo de hojas permitido.",
    );
  }
  let totalCells = 0;
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name] as Sheet | undefined;
    const range = sheet?.["!ref"]
      ? XLSX.utils.decode_range(sheet["!ref"] as string)
      : null;
    if (!range) continue;
    const rows = range.e.r - range.s.r + 1;
    const columns = range.e.c - range.s.c + 1;
    if (rows > MAX_ROWS_PER_WORKSHEET || columns > MAX_COLUMNS_PER_WORKSHEET) {
      throw new HttpError(
        400,
        "INVALID_WORKBOOK",
        "Una hoja excede los límites de filas o columnas permitidos.",
      );
    }
    totalCells += rows * columns;
    if (totalCells > MAX_TOTAL_CELLS) {
      throw new HttpError(
        400,
        "INVALID_WORKBOOK",
        "El libro excede el máximo de celdas permitido para una vista previa.",
      );
    }
  }

  const availableSheets = new Set(workbook.SheetNames);
  const sourceSheets = previewSheetNames.filter((name) =>
    availableSheets.has(name),
  );
  const sourceSheetSet = new Set<string>(sourceSheets);
  if (sourceSheets.length === 0) {
    throw new HttpError(
      422,
      "UNSUPPORTED_WORKBOOK",
      "El libro no contiene hojas de catálogo reconocidas (INVETARIO, Hoja1, Hoja2 o Hoja3).",
    );
  }

  const candidates = sourceSheets.flatMap((name) => {
    const sheet = workbook.Sheets[name] as Sheet | undefined;
    if (!sheet) return [];
    switch (name) {
      case "INVETARIO":
        return readInventorySheet(name, sheet);
      case "Hoja1":
        return readPriceListsSheet(name, sheet);
      case "Hoja2":
        return readFiltersSheet(name, sheet);
      case "Hoja3":
        return readBatteryInventorySheet(name, sheet);
    }
  });
  if (candidates.length > MAX_PREVIEW_ROWS) {
    throw new HttpError(
      400,
      "PREVIEW_ROW_LIMIT_EXCEEDED",
      "El libro contiene más de 1,000 filas de catálogo. Divide la fuente para revisarla por partes.",
    );
  }

  const skuCounts = new Map<string, number>();
  const aliasCounts = new Map<string, Set<string>>();
  for (const row of candidates) {
    if (!row.candidateSku) continue;
    const key = row.candidateSku.toLocaleUpperCase("es-MX");
    skuCounts.set(key, (skuCounts.get(key) ?? 0) + 1);
    const alias = normalizedAlias(key);
    const aliases = aliasCounts.get(alias) ?? new Set<string>();
    aliases.add(key);
    aliasCounts.set(alias, aliases);
  }

  const rows = candidates.map((row): CatalogImportPreviewRow => {
    const key = row.candidateSku?.toLocaleUpperCase("es-MX");
    const alias = key ? normalizedAlias(key) : "";
    const possibleCodeAlias = !!key && (aliasCounts.get(alias)?.size ?? 0) > 1;
    const warnings = [...row.warnings];
    if (key && (skuCounts.get(key) ?? 0) > 1) {
      warnings.push(
        "El mismo SKU aparece más de una vez en las hojas revisadas.",
      );
    }
    if (possibleCodeAlias) {
      warnings.push(
        "Hay códigos parecidos en el libro; se conservaron separados y requieren revisión.",
      );
    }
    return {
      ...row,
      existingProductName: null,
      duplicateInFile: !!key && (skuCounts.get(key) ?? 0) > 1,
      possibleCodeAlias,
      warnings,
    };
  });
  const duplicateSkuGroups = [...skuCounts.values()].filter(
    (count) => count > 1,
  ).length;
  const possibleAliasGroups = [...aliasCounts.values()].filter(
    (group) => group.size > 1,
  ).length;

  return {
    fileName: fileName.replace(/[\\/]/g, "_").slice(0, 180),
    sha256: createHash("sha256").update(buffer).digest("hex"),
    previewedAt: new Date().toISOString(),
    sourceSheets,
    ignoredSheets: workbook.SheetNames.filter(
      (name) => !sourceSheetSet.has(name),
    ),
    rows,
    summary: {
      rows: rows.length,
      rowsWithCandidateSku: rows.filter((row) => row.candidateSku !== null)
        .length,
      missingSku: rows.filter((row) => row.candidateSku === null).length,
      duplicateSkuGroups,
      possibleAliasGroups,
      matchesExistingProducts: 0,
      rowsNeedingMapping: rows.length,
    },
  };
}

export function markExistingProducts(
  preview: CatalogImportPreview,
  existingProducts: ExistingProduct[],
): CatalogImportPreview {
  const existingNames = new Map(
    existingProducts.map((product) => [
      product.sku.toLocaleUpperCase("es-MX"),
      product.name,
    ]),
  );
  const rows = preview.rows.map((row) => {
    const existingProductName = row.candidateSku
      ? (existingNames.get(row.candidateSku.toLocaleUpperCase("es-MX")) ?? null)
      : null;
    const warnings = row.warnings.filter(
      (warning) => warning !== "El SKU ya existe en el catálogo de Supabase.",
    );
    if (existingProductName) {
      warnings.push("El SKU ya existe en el catálogo de Supabase.");
    }
    return { ...row, existingProductName, warnings };
  });
  return {
    ...preview,
    rows,
    summary: {
      ...preview.summary,
      matchesExistingProducts: rows.filter(
        (row) => row.existingProductName !== null,
      ).length,
    },
  };
}

export function maxWorkbookBytes(): number {
  return MAX_WORKBOOK_BYTES;
}
