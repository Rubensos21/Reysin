import { z } from "zod";
import * as XLSX from "xlsx";
import { Decimal } from "decimal.js";
import { calculate, columnName, type Cells, type Cell } from "./calculate.js";
import { HttpError } from "../../errors/http-error.js";
import type { AuthenticatedRequest } from "../../auth/request-auth.js";

export const names = [
  "INVENTARIO",
  "CQ",
  "CARTERA",
  "CASCO",
  "CONSECUTIVO DE NOTAS",
  "CORTE DE CAJA",
  "PRECIOS LLANTERAMA",
  "Hoja1",
  "Hoja2",
  "Hoja3",
] as const;
export const query = z.object({
  name: z.enum(names),
  page: z.coerce.number().int().min(1).max(5000).default(1),
  search: z.string().max(100).default(""),
  column: z.coerce.number().int().min(0).max(200).default(0),
  history: z.enum(["yes", "no"]).default("no"),
});
const field = z.object({
  column: z.number().int().positive().max(200),
  kind: z.enum(["n", "s", "date", "formula", "blank"]),
  value: z.string().max(4000),
});
export const edit = z.object({
  name: z.enum(names),
  revision: z.number().int().positive(),
  row: z.number().int().positive().max(5000),
  insert: z.boolean().optional(),
  template: z.number().int().positive().max(5000).optional(),
  fields: z.array(field).max(200),
});
export interface Sheet {
  rows: number;
  cols: number;
  revision: number;
  cells: Cells;
  merges: { s: { r: number; c: number }; e: { r: number; c: number } }[];
}
export async function sheet(
  auth: AuthenticatedRequest,
  name: string,
): Promise<Sheet> {
  const { data, error } = await auth.supabase
    .from("reyquin_sheets")
    .select("rows,cols,revision,cells,merges")
    .eq("name", name)
    .single();
  if (error)
    throw new HttpError(503, "SHEET_UNAVAILABLE", "No se pudo abrir la hoja.");
  return data as Sheet;
}
function display(cell: Cell, v: string) {
  if (cell.circular || v === cell.v) return cell.w ?? v;
  if (cell.z && !v.startsWith("#") && cell.t !== "s")
    try {
      return XLSX.SSF.format(cell.z, new Decimal(v).toNumber());
    } catch {
      return v;
    }
  return v;
}
export async function readSheet(
  auth: AuthenticatedRequest,
  q: z.infer<typeof query>,
) {
  if (q.history === "yes") {
    const { data, error } = await auth.supabase
      .from("reyquin_edits")
      .select("revision,edited_at,previous,changes,inserted_at_row")
      .eq("sheet", q.name)
      .order("revision", { ascending: false })
      .range((q.page - 1) * 20, q.page * 20 - 1);
    if (error)
      throw new HttpError(
        503,
        "HISTORY_UNAVAILABLE",
        "No se pudo consultar el historial.",
      );
    return { history: data };
  }
  const s = await sheet(auth, q.name),
    values = calculate(s.cells),
    term = q.search.toLocaleLowerCase("es-MX");
  const groups = new Map<number, string>();
  let group = "";
  for (let r = 1; r <= s.rows; r++) {
    if (
      q.name === "CARTERA" &&
      (s.merges.some((m) => m.s.r === r - 1 && m.s.c === 0 && m.e.c > 0) ||
        (s.cells["A" + r]?.t === "s" &&
          !s.cells["A" + r]?.z?.includes("yy") &&
          Array.from(
            { length: s.cols - 1 },
            (_, i) => s.cells[columnName(i + 2) + r],
          ).every((c) => !c?.v && !c?.f)))
    )
      group = s.cells["A" + r]?.v ?? group;
    groups.set(r, group);
  }
  const matches = [];
  for (let row = 1; row <= s.rows; row++) {
    let match =
      !term || (!q.column && groups.get(row)?.toLowerCase().includes(term));
    for (
      let col = q.column || 1;
      !match && col <= (q.column || s.cols);
      col++
    ) {
      const a = columnName(col) + row,
        c = s.cells[a];
      match =
        !!c &&
        display(c, values.get(a) ?? c.v)
          .toLowerCase()
          .includes(term);
    }
    if (match) matches.push(row);
  }
  const columns = Array.from({ length: s.cols }, (_, i) => columnName(i + 1));
  const entries = matches.slice((q.page - 1) * 25, q.page * 25).map((row) => ({
    row,
    group: groups.get(row),
    spans: Object.fromEntries(
      s.merges
        .filter((m) => m.s.r === row - 1 && m.e.r === row - 1)
        .map((m) => [m.s.c, m.e.c - m.s.c + 1]),
    ),
    cells: columns.map((col) => {
      const a = col + row,
        c = s.cells[a];
      if (!c) return null;
      return {
        ...c,
        text: display(c, values.get(a) ?? c.v),
        date: !!c.z && XLSX.SSF.is_date(c.z),
      };
    }),
  }));
  const headerRow =
    ({ INVENTARIO: 5, CASCO: 3, CARTERA: 2 } as Record<string, number>)[
      q.name
    ] ?? 1;
  return {
    rows: s.rows,
    cols: s.cols,
    revision: s.revision,
    total: matches.length,
    entries,
    columns: columns.map((col) => ({
      col,
      label: s.cells[col + headerRow]?.w ?? "",
      kind: defaultKind(s.cells, col, headerRow, s.rows),
    })),
  };
}
function defaultKind(cells: Cells, col: string, header: number, rows: number) {
  const counts = { s: 0, n: 0, date: 0 };
  for (let r = header + 1; r <= rows; r++) {
    const cell = cells[col + r];
    if (!cell || cell.f || cell.t === "e") continue;
    counts[cell.z && XLSX.SSF.is_date(cell.z) ? "date" : cell.t]++;
  }
  return counts.date > counts.s && counts.date >= counts.n
    ? "date"
    : counts.n > counts.s
      ? "n"
      : "s";
}
function makeCell(f: z.infer<typeof field>, old?: Cell): Cell {
  const invalid = () =>
    new HttpError(
      422,
      "INVALID_CELL",
      "Revisa el valor de la columna " + columnName(f.column) + ".",
    );
  if (f.kind === "formula") {
    const formula = f.value.replace(/^=/, "").toUpperCase().replace(/\s+/g, "");
    if (!formula || formula.length > 500) throw invalid();
    return { v: "", t: "n", f: formula, z: old?.z };
  }
  if (f.kind === "blank") return { v: "", t: "s" };
  if (f.kind === "s") return { v: f.value, t: "s" };
  if (f.kind === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.value)) throw invalid();
    const d = new Date(f.value + "T00:00:00Z");
    if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== f.value)
      throw invalid();
    return {
      v: String((+d - Date.UTC(1899, 11, 30)) / 86400000),
      t: "n",
      z: "dd/mm/yyyy",
      w: f.value.split("-").reverse().join("/"),
    };
  }
  if (!/^[+-]?\d{1,16}(?:\.\d{1,16})?$/.test(f.value)) throw invalid();
  const z = old?.z;
  return {
    t: "n",
    v: f.value,
    z,
    w: z ? XLSX.SSF.format(z, new Decimal(f.value).toNumber()) : f.value,
  };
}
export async function saveSheet(
  auth: AuthenticatedRequest,
  input: z.infer<typeof edit>,
) {
  const s = await sheet(auth, input.name);
  if (s.revision !== input.revision)
    throw new HttpError(
      409,
      "CONFLICT",
      "La hoja cambió. Vuelve a abrir la fila.",
    );
  const changes: Cells = {};
  if (
    (input.insert &&
      (!input.template || input.row > s.rows || s.rows >= 5000)) ||
    input.row > s.rows + 1 ||
    input.fields.some((f) => f.column > s.cols) ||
    (input.template &&
      (input.template > s.rows ||
        input.row !== (input.insert ? input.template + 1 : s.rows + 1)))
  )
    throw new HttpError(422, "INVALID_ROW", "Fila o columna fuera de la hoja.");
  if (input.template) {
    for (let i = 1; i <= s.cols; i++) {
      const col = columnName(i),
        old = s.cells[col + input.template];
      if (old?.f && !old.circular) {
        changes[col + input.row] = {
          t: "n",
          v: "",
          z: old.z,
          f: old.f.replace(
            /([A-Z]+)(\d+)/g,
            (_, c, r) => c + (Number(r) + input.row - input.template!),
          ),
        };
      }
    }
  }
  for (const f of input.fields) {
    const col = columnName(f.column),
      a = col + input.row;
    if (!input.insert && s.cells[a]?.circular)
      throw new HttpError(
        422,
        "CIRCULAR_REFERENCE",
        "Se conserva la referencia circular del archivo original.",
      );
    changes[a] = makeCell(
      f,
      input.template ? s.cells[col + input.template] : s.cells[a],
    );
  }
  if (!Object.keys(changes).length)
    throw new HttpError(422, "EMPTY_EDIT", "Captura al menos un dato.");
  const baseline = input.insert
    ? shiftRows(s.cells, input.row, input.name)
    : s.cells;
  const values = calculate({ ...baseline, ...changes });
  for (const [a, v] of values)
    if (v.startsWith("#") && (changes[a] || baseline[a]?.v !== v))
      throw new HttpError(
        422,
        "FORMULA_ERROR",
        "Revisa la fórmula o los datos de " + a + " (" + v + ").",
      );
  const { error } = await auth.supabase.rpc(
    input.insert ? "insert_reyquin_row" : "edit_reyquin_row",
    {
      p_sheet: input.name,
      p_revision: input.revision,
      p_row: input.row,
      p_changes: changes,
    },
  );
  if (error)
    throw new HttpError(
      error.code === "40001" ? 409 : 422,
      "EDIT_FAILED",
      error.code === "40001"
        ? "Otra persona guardó cambios. Actualiza la hoja."
        : "No se pudo guardar la fila.",
    );
  return { revision: s.revision + 1 };
}
export function shiftRows(cells: Cells, at: number, name: string): Cells {
  const baseline: Cells = {};
  for (const [address, cell] of Object.entries(cells)) {
    const coord = /^([A-Z]+)(\d+)$/.exec(address)!;
    const row = Number(coord[2]);
    const target = coord[1] + (row >= at ? row + 1 : row);
    let formula = cell.f?.replace(
      /([A-Z]+)(\d+)/g,
      (_, col, r) => col + (Number(r) >= at ? Number(r) + 1 : Number(r)),
    );
    if (formula && row >= at)
      formula = formula.replace(
        /:([A-Z]+)(\d+)\)/g,
        (_, col, r) => ":" + col + (Number(r) === at - 1 ? at : r) + ")",
      );
    if (name === "CORTE DE CAJA" && coord[1] === "K" && row === at && formula)
      formula = formula.replace(
        /K(\d+)/g,
        (_, r) => "K" + (Number(r) === row - 1 ? row : r),
      );
    baseline[target] = cell.f ? { ...cell, f: formula } : cell;
  }
  return baseline;
}
