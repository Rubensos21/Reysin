import { deflateRawSync } from "node:zlib";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import {
  createCatalogImportPreview,
  markExistingProducts,
} from "./excel-import-preview.js";

function workbookBuffer(): Buffer {
  const workbook = XLSX.utils.book_new();
  const inventory = XLSX.utils.aoa_to_sheet([
    ["INVENTARIO"],
    [],
    [],
    [],
    ["LTH", "MAS IVA", "IVA", "TOTAL"],
    ["L22F-450", 1_000, null, null],
  ]);
  inventory.C6 = { t: "n", f: "B6*16%", v: 160 };
  XLSX.utils.book_append_sheet(workbook, inventory, "INVETARIO");

  const priceList = XLSX.utils.aoa_to_sheet([
    ["LTH", null, null, null, "AMERICA"],
    ["L22F450", 1_500, null, null, null],
  ]);
  XLSX.utils.book_append_sheet(workbook, priceList, "Hoja1");

  const filters = XLSX.utils.aoa_to_sheet([
    ["FILTROS"],
    ["Aditivo MC-2", null, null, 59],
  ]);
  XLSX.utils.book_append_sheet(workbook, filters, "Hoja2");

  const batteryInventory = XLSX.utils.aoa_to_sheet([
    ["LTH", "MAS IVA", "IVA", "TOTAL", "CANTIDAD"],
    ["L22F-450", 1_000, null, null, 2],
  ]);
  XLSX.utils.sheet_add_aoa(
    batteryInventory,
    [["AMERICA"], ["AM22F-450", 900]],
    { origin: "A23" },
  );
  XLSX.utils.book_append_sheet(workbook, batteryInventory, "Hoja3");
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["Cliente fuera del alcance"]]),
    "CARTERA",
  );
  return XLSX.write(workbook, { bookType: "xlsx", type: "buffer" }) as Buffer;
}

function zipWithHighlyCompressedEntry(): Buffer {
  const name = Buffer.from("xl/test.xml");
  const contents = Buffer.from("A".repeat(10_000));
  const compressed = deflateRawSync(contents);
  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(contents.length, 22);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);

  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(contents.length, 24);
  central.writeUInt16LE(name.length, 28);
  name.copy(central, 46);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length + compressed.length, 16);
  return Buffer.concat([local, compressed, central, end]);
}

describe("createCatalogImportPreview", () => {
  it("lee solo las hojas de catálogo, conserva fórmulas y no sugiere importación automática", async () => {
    const preview = await createCatalogImportPreview(
      workbookBuffer(),
      "inventario.xlsx",
    );

    expect(preview.sourceSheets).toEqual([
      "INVETARIO",
      "Hoja1",
      "Hoja2",
      "Hoja3",
    ]);
    expect(preview.ignoredSheets).toEqual(["CARTERA"]);
    expect(preview.rows).toHaveLength(5);
    expect(preview.summary.rowsNeedingMapping).toBe(5);
    expect(preview.summary.matchesExistingProducts).toBe(0);

    const inventoryRow = preview.rows.find(
      (row) => row.sourceSheet === "INVETARIO" && row.sourceRow === 6,
    );
    expect(inventoryRow?.candidateSku).toBe("L22F-450");
    expect(inventoryRow?.sourceCells.C6).toEqual({
      value: 160,
      formula: "B6*16%",
    });
    expect(inventoryRow?.warnings).toContain(
      "Falta mapear categoría, unidad y modalidad de seguimiento.",
    );
    expect(preview.sha256).toMatch(/^[a-f\d]{64}$/);
  });

  it("marca duplicados, alias probables y SKU existentes sin fusionarlos", async () => {
    const preview = await createCatalogImportPreview(
      workbookBuffer(),
      "inventario.xlsx",
    );
    const enriched = markExistingProducts(preview, [
      { sku: "L22F-450", name: "Batería ya registrada" },
    ]);
    const inventoryRow = enriched.rows.find(
      (row) => row.sourceSheet === "INVETARIO" && row.sourceRow === 6,
    );
    const priceListRow = enriched.rows.find(
      (row) => row.sourceSheet === "Hoja1" && row.sourceRow === 2,
    );

    expect(enriched.summary.duplicateSkuGroups).toBe(1);
    expect(inventoryRow?.duplicateInFile).toBe(true);
    expect(inventoryRow?.possibleCodeAlias).toBe(true);
    expect(inventoryRow?.existingProductName).toBe("Batería ya registrada");
    expect(priceListRow?.candidateSku).toBe("L22F450");
    expect(priceListRow?.possibleCodeAlias).toBe(true);
    expect(enriched.summary.matchesExistingProducts).toBe(2);
  });

  it("rechaza una entrada que no sea un archivo ZIP/XLSX", async () => {
    await expect(
      createCatalogImportPreview(
        Buffer.from("not a workbook"),
        "inventario.xlsx",
      ),
    ).rejects.toMatchObject({ code: "INVALID_WORKBOOK" });
  });

  it("rechaza rangos combinados que podrían agotar memoria", async () => {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([["L22F-450"]]);
    sheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 1_048_575, c: 16_383 } }];
    XLSX.utils.book_append_sheet(workbook, sheet, "INVETARIO");
    const buffer = XLSX.write(workbook, {
      bookType: "xlsx",
      type: "buffer",
    }) as Buffer;

    await expect(
      createCatalogImportPreview(buffer, "malicioso.xlsx"),
    ).rejects.toMatchObject({ code: "INVALID_WORKBOOK" });
  });

  it("rechaza entradas ZIP con una proporción de compresión excesiva", async () => {
    await expect(
      createCatalogImportPreview(
        zipWithHighlyCompressedEntry(),
        "comprimido.xlsx",
      ),
    ).rejects.toMatchObject({ code: "INVALID_WORKBOOK" });
  });
});
