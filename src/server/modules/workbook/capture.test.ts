import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import * as XLSX from "xlsx";
import { unzipSync } from "fflate";
import { calculate, type Cells } from "./calculate.js";
import { captureSchema, prepare } from "./capture.js";
import { renderWorkbook, type Snapshot } from "./export.js";
import { forms, type Name } from "./forms.js";
import { names, shiftRows, type Sheet } from "./service.js";

const empty: Sheet = { cells: {}, revision: 1, rows: 1, cols: 10, merges: [] };
const date = "2026-11-05",
  folio = "TEST-0001",
  client = "Cliente de prueba",
  model = "Modelo de prueba",
  quantity = "3",
  price = "10.10",
  cost = "4.20",
  amount = "20.00";
const item = { model, quantity, price, cost };
const note = captureSchema.parse({
  name: "CONSECUTIVO DE NOTAS",
  revision: 1,
  action: "note",
  values: { date, folio, client },
  items: [item, { ...item, quantity: "2" }],
  preview: true,
});
it("calcula la nota sin redondeos intermedios y conserva el folio una sola vez", () => {
  const { steps, result } = prepare(empty, note);
  expect(result.totals).toEqual({
    Total: "50.50",
    Costo: "21.00",
    Utilidad: "29.50",
  });
  expect(steps[0].changes.B2.v).toBe(folio);
  expect(steps[1].changes.B3).toBeUndefined();
  expect(steps[1].changes.J3.f).toBe("G3-I3");
  expect(empty.cells).toEqual({});
});
it("rechaza revisiones obsoletas, fórmulas en importes y folios duplicados", () => {
  expect(() => prepare(empty, { ...note, revision: 2 })).toThrow(/cambió/);
  expect(() =>
    prepare(empty, { ...note, items: [{ ...item, price: "=D3" }] }),
  ).toThrow(/importe/);
  expect(() =>
    prepare({ ...empty, rows: 2, cells: { B2: { t: "s", v: folio } } }, note),
  ).toThrow(/existe/);
});
it("protege el saldo de cartera y elige el adeudo del cliente", () => {
  const s: Sheet = {
    ...empty,
    rows: 3,
    cells: {
      A1: { t: "s", v: client },
      A2: { t: "s", v: "FECHA" },
      C3: { t: "n", v: "10" },
      J3: { t: "n", v: "", f: "C3-F3" },
    },
  };
  const payment = {
    ...note,
    name: "CARTERA" as const,
    items: [],
    action: "payment",
    values: { customer: "1", debt: "3", date, amount },
  };
  expect(() => prepare(s, payment)).toThrow(/supera/);
  expect(
    prepare(s, { ...payment, values: { ...payment.values, amount: "0.01" } })
      .result.totals,
  ).toEqual({ "Saldo pendiente": "9.99" });
});
it("rechaza una salida sin existencia", () => {
  const s: Sheet = {
    ...empty,
    rows: 4,
    cells: {
      A4: { t: "s", v: "GPO 1" },
      B4: { t: "n", v: "1" },
      E4: { t: "n", v: "", f: "B4+C4-D4" },
    },
  };
  expect(() =>
    prepare(s, {
      ...note,
      name: "CASCO",
      items: [],
      action: "out",
      values: { product: "4", period: "2", quantity: "2" },
    }),
  ).toThrow(/negativo/);
});

it.skipIf(!process.env.REYQUIN_SOURCE)(
  "abre las diez hojas reales, captura y vuelve a abrir el XLSX conservando el formato",
  () => {
    const bytes = readFileSync(process.env.REYQUIN_SOURCE!);
    const book = XLSX.read(bytes, { cellNF: true });
    const snap: Snapshot = {
      hash: createHash("sha256").update(bytes).digest("hex"),
      template: bytes.toString("base64"),
      sheets: [],
    };
    for (const name of names) {
      const source = name === "INVENTARIO" ? "INVETARIO" : name;
      const tab = book.Sheets[source],
        range = XLSX.utils.decode_range(tab["!ref"]!);
      const cells: Cells = {};
      for (const [a, c] of Object.entries(tab)) {
        if (a.startsWith("!") || c.t === "z") continue;
        cells[a] = {
          t: c.t,
          v: c.t === "e" ? c.w : String(c.v),
          f: c.f,
          z: c.z,
          w: c.w,
        };
      }
      for (const [a, val] of calculate(cells))
        if (val === "#CYCLE!" && /^[BCD]\d+$/.test(a)) cells[a].circular = true;
      snap.sheets.push({
        name,
        source,
        revision: 1,
        rows: range.e.r + 1,
        cols: range.e.c + 1,
        cells,
        merges: structuredClone(tab["!merges"] ?? []),
        layout: [],
      });
    }
    expect(renderWorkbook(snap).equals(bytes)).toBe(true);
    function run(name: Name, action: string, values: Record<string, string>) {
      const s = snap.sheets.find((tab) => tab.name === name)!;
      const { steps, result } = prepare(s, {
        ...note,
        name,
        action,
        revision: s.revision,
        values,
        items: action === "note" ? note.items : [],
      });
      for (const step of steps) {
        if (step.insert) {
          s.cells = shiftRows(s.cells, step.row, name);
          s.rows++;
          for (const m of s.merges) {
            if (m.s.r >= step.row - 1) m.s.r++;
            if (m.e.r >= step.row - 1) m.e.r++;
          }
        }
        if (step.heading)
          s.merges.push({
            s: { r: step.row - 1, c: 0 },
            e: { r: step.row - 1, c: 9 },
          });
        s.layout.push({
          row: step.row,
          at: step.insert ? step.row : null,
          style: step.styleRow ?? null,
        });
        s.rows = Math.max(s.rows, step.row);
        Object.assign(s.cells, step.changes);
        s.revision++;
      }
      return result;
    }
    const category = "5",
      base = "100.00",
      total = "116.00",
      stock = "5";
    const inv = run("INVENTARIO", "new", { model, base, stock, category });
    const product = String(inv.row);
    run("INVENTARIO", "in", { product, quantity, period: "7" });
    run("INVENTARIO", "out", { product, quantity, period: "7" });
    expect(
      run("INVENTARIO", "return", { product, quantity, period: "11" }).totals[
        "Existencia final"
      ],
    ).toBe("8");
    run("CQ", "battery", { date, model, status: "Registrada" });
    const cq = run("CQ", "sale", { ...item, client, folio, date });
    expect(cq.totals["Utilidad de la hoja"]).toBe("1.70");
    const customers = forms("CARTERA", snap.sheets[2])[0].fields[0].choices!;
    expect(customers.some((c) => c.value === "288")).toBe(true);
    expect(customers.some((c) => c.value === "811")).toBe(false);
    const customer = String(run("CARTERA", "customer", { client }).row);
    const debt = String(
      run("CARTERA", "charge", { customer, date, folio, amount }).row,
    );
    run("CARTERA", "charge", { customer, date, folio: folio + "B", amount });
    run("CARTERA", "payment", {
      customer,
      debt: String(+debt + 1),
      date,
      amount: "4.55",
    });
    expect(
      run("CARTERA", "payment", {
        customer,
        debt: String(+debt + 1),
        date,
        amount: "1.45",
      }).totals["Saldo pendiente"],
    ).toBe("14.00");
    run("CASCO", "in", { product: "4", period: "2", quantity });
    run("CASCO", "out", { product: "4", period: "2", quantity });
    const nr = run("CONSECUTIVO DE NOTAS", "note", { date, folio, client }).row;
    expect(nr).toBe(905);
    const cash = run("CORTE DE CAJA", "income", {
      date,
      concept: model,
      amount,
    });
    expect(
      run("CORTE DE CAJA", "expense", { date, concept: model, amount }).totals[
        "Saldo actualizado"
      ],
    ).toBe(cash.totals["Saldo anterior"]);
    const lp = run("PRECIOS LLANTERAMA", "new", { model, base, core: "3" });
    run("PRECIOS LLANTERAMA", "update", {
      product: String(lp.row),
      base,
      core: "2",
    });
    for (const action of ["lth", "america"])
      run("Hoja1", action, { model, first: total, second: base });
    const filter = run("Hoja2", "filter", { model: "=2+2", total, stock });
    expect(filter.totals["Precio sugerido"]).toBe("145.00");
    run("Hoja3", "base", { category: "1", model, base, stock });
    run("Hoja3", "total", { category: "24", model, total, stock });
    for (const tab of snap.sheets)
      expect(forms(tab.name as Name, tab).length).toBeGreaterThan(0);
    const exported = renderWorkbook(snap);
    const out = XLSX.read(exported, { cellNF: true });
    expect(out.SheetNames).toEqual(book.SheetNames);
    for (const [tab, addr] of [
      ["CQ", "E" + cq.row],
      ["CORTE DE CAJA", "A" + cash.row],
      ["CONSECUTIVO DE NOTAS", "A" + nr],
    ])
      expect(XLSX.SSF.is_date(out.Sheets[tab][addr].z)).toBe(true);
    expect(out.Sheets.INVETARIO["A" + (inv.row + 1)].v).toBe("AMERICA");
    expect(out.Sheets.Hoja2["A" + filter.row].v).toBe("=2+2");
    expect(out.Sheets.Hoja2["A" + filter.row].f).toBeUndefined();
    expect(out.Sheets["CONSECUTIVO DE NOTAS"]["J" + nr].v).toBe(17.7);
    expect(out.Sheets.INVETARIO["DO" + product].v).toBe(8);
    expect(out.Sheets.CQ["L" + (cq.row + 1)].f).toBe("SUM(K2:K" + cq.row + ")");
    expect(out.Sheets.CARTERA["!merges"]?.length).toBe(
      book.Sheets.CARTERA["!merges"]!.length + 1,
    );
    const src = unzipSync(bytes),
      dest = unzipSync(exported);
    for (const path of Object.keys(src).filter(
      (p) =>
        p.includes("printerSettings") ||
        p.includes("styles.xml") ||
        p.includes("theme/"),
    ))
      expect(Buffer.from(dest[path]).equals(src[path])).toBe(true);
    for (const tab of snap.sheets) {
      const saved = out.Sheets[tab.source],
        results = calculate(tab.cells);
      for (const [a, c] of Object.entries(tab.cells)) {
        if (c.f && saved[a]?.f !== c.f)
          throw Error(tab.name + "!" + a + " cambió de fórmula");
        if (
          c.f &&
          !c.circular &&
          !results.get(a)?.startsWith("#") &&
          saved[a].v !== Number(results.get(a))
        )
          throw Error(tab.name + "!" + a + " valor calculado diferente");
      }
    }
  },
  60000,
);
