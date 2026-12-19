import { createHash } from "node:crypto";
import { z } from "zod";
import { Decimal as DecimalBase } from "decimal.js";
import type {
  Field,
  CaptureResult,
} from "../../../../packages/contracts/src/workbook.js";
import { calculate, columnName, type Cells, type Cell } from "./calculate.js";
import { forms, firstEntry, groups, rows, categories } from "./forms.js";
import { names, sheet, shiftRows, type Sheet } from "./service.js";
import { HttpError } from "../../errors/http-error.js";
import type { AuthenticatedRequest } from "../../auth/request-auth.js";

const Decimal = DecimalBase.clone({ precision: 32 });
const record = z.record(
  z.string().regex(/^[A-Za-z]{1,20}$/),
  z
    .string()
    .trim()
    .max(180)
    .regex(/^[^\p{Cc}]*$/u),
);
export const captureSchema = z
  .object({
    name: z.enum(names),
    revision: z.int().positive(),
    action: z.string().max(24),
    values: record,
    items: z.array(record).max(25).default([]),
    preview: z.boolean(),
  })
  .strict();
type Input = z.infer<typeof captureSchema>;
type Step = {
  row: number;
  changes: Cells;
  insert?: boolean;
  styleRow?: number;
  heading?: boolean;
};
const invalid = (message: string): never => {
  throw new HttpError(422, "INVALID_CAPTURE", message);
};
const conflict = () =>
  new HttpError(
    409,
    "CONFLICT",
    "La hoja cambió. Actualiza el formulario y revisa los datos antes de guardar.",
  );
const text = (v: string): Cell => ({ t: "s", v });
const num = (v: string, z = "#,##0.00"): Cell => ({ t: "n", v, z });
const formula = (f: string, z?: string): Cell => ({ ...num("", z), f });
function date(v: string): Cell {
  if (!z.iso.date().safeParse(v).success || v < "1900-03-01")
    invalid("Fecha inválida.");
  return {
    ...num(
      String((Date.parse(v) - Date.UTC(1899, 11, 30)) / 86400000),
      "dd/mm/yyyy",
    ),
    w: v.split("-").reverse().join("/"),
  };
}
function validate(fields: Field[], values: Input["values"]) {
  if (Object.keys(values).some((k) => !fields.some((f) => f.key === k)))
    invalid("Campos inesperados.");
  for (const f of fields) {
    const v = values[f.key];
    if (!v) {
      if (f.optional) continue;
      invalid("Completa el campo «" + f.label + "».");
    }
    if (
      f.kind === "select" &&
      !f.choices?.some(
        (c) => c.value === v && (!f.parent || values[f.parent] === c.parent),
      )
    )
      invalid("Revisa «" + f.label + "».");
    if (f.kind === "quantity" && !/^[1-9]\d{0,7}$/.test(v))
      invalid("La cantidad debe ser un entero positivo.");
    if (
      (f.kind === "amount" || f.kind === "positive") &&
      (!/^\d{1,11}(\.\d{1,4})?$/.test(v) ||
        (f.kind === "positive" && new Decimal(v).lte(0)))
    )
      invalid("Revisa el importe de «" + f.label + "».");
  }
}

export function prepare(s: Sheet, input: Input) {
  const { name, values: v, items, action } = input;
  if (input.revision !== s.revision) throw conflict();
  const config = forms(name, s).find((o) => o.action === action);
  if (!config)
    throw new HttpError(422, "INVALID_CAPTURE", "Operación inválida.");
  validate(config.fields, v);
  if (Boolean(items.length) !== Boolean(config.items))
    invalid("Revisa los productos de la nota.");
  for (const item of items) validate(config.items!, item);
  const steps: Step[] = [],
    totals: Record<string, string> = {};
  let cells = { ...s.cells },
    height = s.rows,
    row = 0;
  const labels: Record<string, string> = {};
  const read = (a: string) => cells[a]?.v?.trim() || "";
  const occupied = (a: string) => Boolean(read(a) || cells[a]?.f);
  function next(cols: string, start = 2) {
    for (let r = height; r >= start; r--)
      if ([...cols].some((c) => occupied(c + r))) return r + 1;
    return start;
  }
  function unique(col: string, value: string, start = 2, end = height) {
    for (let r = start; r <= end; r++)
      if (read(col + r).toUpperCase() === value.toUpperCase())
        invalid("Ya existe ese folio, cliente o modelo en esta sección.");
  }
  function put(
    r: number,
    data: Record<string, Cell | undefined>,
    styleRow?: number,
    insert = false,
    heading = false,
  ) {
    if (insert && r <= height) {
      cells = shiftRows(cells, r, name);
      height++;
    } else {
      insert = false;
      height = Math.max(height, r);
    }
    if (height > 5000) invalid("La hoja llegó al límite de filas.");
    const changes: Cells = {};
    for (const [col, c] of Object.entries(data))
      if (c) {
        const a = col + r;
        if (cells[a]?.circular)
          invalid("Hay una referencia circular protegida en " + a + ".");
        cells[a] = changes[a] = c;
      }
    steps.push({ row: r, changes, styleRow, insert, heading });
  }
  const opt = (value: string) => (value ? num(value) : undefined);
  const qty = (value: string) => num(value, "0");
  if (v.stock && !/^\d{1,8}$/.test(v.stock))
    invalid("La existencia debe ser un número entero de cero o más piezas.");
  function show(r: number, map: Record<string, string>) {
    for (const [col, label] of Object.entries(map)) labels[label] = col + r;
  }
  function section() {
    const from = Number(v.category),
      end =
        categories(s, name === "INVENTARIO" ? 5 : 1).find((r) => r > from) ??
        height + 1;
    unique("A", v.model, from + 1, end - 1);
    let r = end;
    if (end > height) {
      r = next("A", from + 1);
      while (
        r <= height &&
        Object.keys(cells).some(
          (a) =>
            a.match(/\d+$/)?.[0] === String(r) &&
            !cells[a].f &&
            read(a) &&
            read(a) !== "0",
        )
      )
        r++;
    }
    return { r, insert: end <= height };
  }
  switch (name) {
    case "INVENTARIO":
    case "CASCO": {
      const core = name === "CASCO";
      if (action === "new") {
        const { r, insert } = section();
        row = r;
        if (
          categories(
            {
              ...s,
              cells: { ...s.cells, ["A" + r]: text(v.model) },
              rows: Math.max(s.rows, r),
            },
            r,
          ).includes(r)
        )
          invalid("El nombre está reservado para una sección.");
        const data: Cells = {
          A: text(v.model),
          B: num(v.base),
          C: formula("B" + r + "*16%"),
          D: formula("B" + r + "+C" + r),
          G: qty(v.stock),
          DP: formula("DO" + r + "*D" + r),
        };
        for (let i = 7; i <= 115; i += 4) {
          const ref = (offset: number) => columnName(i + offset) + r;
          data[columnName(i + 4)] = formula(
            ref(0) +
              "-" +
              ref(1) +
              "+" +
              ref(2) +
              (i === 7 ? "" : "+" + ref(3)),
            "0",
          );
        }
        put(r, data, 6, insert);
        show(r, {
          C: "IVA",
          D: "Precio con IVA",
          DO: "Existencia",
          DP: "Valor",
        });
      } else {
        row = Number(v.product);
        const anchor = Number(v.period),
          width = core ? 3 : 4;
        const offset =
          action === "return" ? 3 : (action === "in") === core ? 1 : 2;
        const col = columnName(anchor + offset),
          a = col + row,
          stock = columnName(anchor + width) + row;
        if (
          cells[a]?.f ||
          !cells[stock]?.f ||
          !cells[stock].f?.match(/[A-Z]+\d+/g)?.includes(a)
        )
          invalid(
            "Este bloque usa una fórmula especial. Revisa la hoja antes de cambiarlo.",
          );
        if (read(a) && !/^\d+(\.\d+)?$/.test(read(a)))
          invalid("Revisa el valor previo del movimiento.");
        put(row, {
          [col]: qty(new Decimal(read(a) || 0).plus(v.quantity).toFixed()),
        });
        labels["Acumulado del movimiento"] = a;
        labels["Existencia del bloque"] = stock;
        labels["Existencia final"] = (core ? "CE" : "DO") + row;
      }
      break;
    }
    case "CQ": {
      if (action === "battery") {
        row = next("ABC");
        put(
          row,
          {
            A: date(v.date),
            B: text(v.model),
            C: v.status ? text(v.status) : undefined,
          },
          14,
        );
      } else {
        unique("F", v.folio);
        row = next("EFGHIJ");
        const r = row;
        const total = cells["L" + r]?.f;
        if (
          total &&
          (!/^SUM\(K2:K\d+\)$/.test(total) || occupied("L" + (r + 1)))
        )
          invalid("Revisa el subtotal de CQ antes de continuar.");
        if (!total && occupied("L" + r)) invalid("La fila ya tiene un costo.");
        put(
          r,
          {
            E: date(v.date),
            F: text(v.folio),
            G: text(v.client),
            H: qty(v.quantity),
            I: text(v.model),
            J: num(v.price),
            K: formula("J" + r),
            L: num(v.cost),
            M: formula("K" + r + "-L" + r),
            N: formula("M" + r + "-L" + r),
          },
          2,
        );
        if (total) put(r + 1, { L: formula("SUM(K2:K" + r + ")") }, 14);
        show(r, {
          K: "Total",
          M: "Total menos costo",
          N: "Utilidad de la hoja",
        });
      }
      break;
    }
    case "CONSECUTIVO DE NOTAS": {
      unique("B", v.folio);
      row = next("ABCDEFH");
      let sales = new Decimal(0),
        cost = new Decimal(0);
      for (const [index, item] of items.entries()) {
        const r = row + index;
        const insert = ["G", "I", "J"].some(
          (c) =>
            occupied(c + r) &&
            ![
              "F" + r + "*D" + r,
              "D" + r + "*F" + r,
              "D" + r + "*H" + r,
              "H" + r + "*D" + r,
              "G" + r + "-I" + r,
            ].includes(cells[c + r].f || ""),
        );
        put(
          r,
          {
            ...(!index
              ? { A: date(v.date), B: text(v.folio), C: text(v.client) }
              : {}),
            D: qty(item.quantity),
            E: text(item.model),
            F: num(item.price),
            G: formula("F" + r + "*D" + r),
            H: num(item.cost),
            I: formula("D" + r + "*H" + r),
            J: formula("G" + r + "-I" + r),
          },
          2,
          insert,
        );
        sales = sales.plus(new Decimal(item.price).mul(item.quantity));
        cost = cost.plus(new Decimal(item.cost).mul(item.quantity));
      }
      totals.Total = sales.toFixed(2);
      totals.Costo = cost.toFixed(2);
      totals.Utilidad = sales.minus(cost).toFixed(2);
      break;
    }
    case "CORTE DE CAJA": {
      row = next("ABCDEFGHIJ");
      if (
        !occupied("K" + (row - 1)) ||
        (!cells["K" + row]?.f && occupied("K" + row))
      )
        invalid("Revisa el saldo anterior de la caja.");
      const refs: Cells = {};
      for (const key of "CDEFGH") if (v[key]) refs[key] = text(v[key]);
      put(
        row,
        {
          A: date(v.date),
          B: text(v.concept),
          ...refs,
          [action === "income" ? "I" : "J"]: num(v.amount),
          K: formula("K" + (row - 1) + "+I" + row + "-J" + row),
        },
        3,
      );
      labels["Saldo anterior"] = "K" + (row - 1);
      labels["Saldo actualizado"] = "K" + row;
      break;
    }

    case "CARTERA": {
      const headers = groups(s),
        h = Number(v.customer);
      if (action === "customer") {
        if (
          headers.some(
            (r) => read("A" + r).toUpperCase() === v.client.toUpperCase(),
          )
        )
          invalid("Ese cliente ya existe.");
        row = height + 1;
        put(row, { A: text(v.client) }, 1, false, true);
        const headings: Cells = {};
        for (const col of "ABCDEFGHIJ")
          if (read(col + 2)) headings[col] = text(read(col + 2));
        put(row + 1, headings, 2);
        const r = row + 2;
        put(
          r,
          {
            J: formula("C" + r + "-F" + r + "-I" + r),
            K: formula("SUM(J" + r + ":J" + r + ")"),
          },
          6,
        );
      } else if (action === "payment") {
        const debt = Number(v.debt);
        const due = calculate(cells).get("J" + debt)!;
        if (new Decimal(v.amount).gt(due))
          invalid("El abono supera el saldo de la nota.");
        row = debt + 1;
        const insert = row <= height;
        put(
          row,
          {
            E: date(v.date),
            F: num(v.amount),
            G: v.reference ? text(v.reference) : undefined,
          },
          3,
          insert,
        );
        const original = cells["J" + debt].f;
        if (!original || original.length > 480)
          invalid("Revisa la fórmula del saldo de esta nota.");
        put(debt, { J: formula("(" + original + ")-F" + row) });
        labels["Saldo pendiente"] = "J" + debt;
      } else {
        const from = firstEntry(s, h),
          end = (headers.find((r) => r > h) ?? height + 1) - 1;
        unique("B", v.folio, from, end);
        const total = rows(s, from).find(
          (r) =>
            r <= end && cells["K" + r]?.f === "SUM(J" + from + ":J" + r + ")",
        );
        const stop = total ?? from;
        const free = rows(s, from).find(
          (r) =>
            r <= stop &&
            ![..."ABCDEFGHI"].some((c) => occupied(c + r)) &&
            (!occupied("J" + r) ||
              /^C\d+-F\d+(-I\d+)?$/.test(cells["J" + r].f ?? "")),
        );
        const r = free ?? stop;
        row = r;
        put(
          r,
          {
            A: date(v.date),
            B: text(v.folio),
            C: num(v.amount),
            J: formula("C" + r + "-F" + r + "-I" + r),
          },
          3,
          !free,
        );
        if (total) {
          const last = free ? total : total + 1;
          put(last, { K: formula("SUM(J" + from + ":J" + last + ")") });
          labels["Saldo del cliente"] = "K" + last;
        }
        labels["Saldo de la nota"] = "J" + r;
      }
      break;
    }
    case "PRECIOS LLANTERAMA": {
      if (action === "new") unique("A", v.model);
      const r = action === "new" ? next("A") : Number(v.product);
      row = r;
      put(
        r,
        {
          A: action === "new" ? text(v.model) : undefined,
          B: num(v.base),
          C: formula("B" + r + "*35%"),
          D: formula("B" + r + "-C" + r),
          E: formula("D" + r + "*7%"),
          F: formula("D" + r + "-E" + r),
          G: num(v.core),
          H: formula("F" + r + "-G" + r),
          I: formula("H" + r + "*16%"),
          J: formula("H" + r + "+I" + r),
          K: opt(v.yuri),
          L: formula("K" + r + "*16%"),
          M: formula("K" + r + "+L" + r),
          P: opt(v.factor),
          Q: formula("F" + r + "*P" + r),
          R: opt(v.ref),
        },
        2,
        action === "new" &&
          Object.keys(cells).some(
            (a) => a.match(/\d+$/)?.[0] === String(r) && !cells[a].f && read(a),
          ),
      );
      show(r, {
        H: "Subtotal",
        I: "IVA",
        J: "Precio final",
        M: "Yuri con IVA",
        Q: "Importe por factor",
      });
      break;
    }
    case "Hoja1": {
      const lth = action === "lth",
        cols = lth ? "ABC" : "EFG";
      unique(cols[0], v.model);
      row = next(cols);
      put(
        row,
        {
          [cols[0]]: text(v.model),
          [cols[1]]: num(v.first),
          [cols[2]]: num(v.second),
        },
        2,
      );
      show(row, { [cols[1]]: "Precio 1", [cols[2]]: "Precio 2" });
      break;
    }
    case "Hoja2": {
      unique("A", v.model);
      const r = next("ABCDEFG");
      row = r;
      put(
        r,
        {
          A: text(v.model),
          B: formula("D" + r + "/1.16"),
          C: formula("B" + r + "*0.16"),
          D: num(v.total),
          E: formula("D" + r + "/0.8"),
          F: opt(v.ref),
          G: qty(v.stock),
        },
        2,
      );
      show(r, { B: "Precio sin IVA", C: "IVA", E: "Precio sugerido" });
      break;
    }
    case "Hoja3": {
      const { r, insert } = section();
      row = r;
      put(
        r,
        {
          A: text(v.model),
          B: action === "base" ? num(v.base) : formula("D" + r + "/1.16"),
          C: formula("B" + r + "*16%"),
          D: action === "total" ? num(v.total) : formula("B" + r + "+C" + r),
          E: qty(v.stock),
        },
        2,
        insert,
      );
      show(r, { B: "Precio sin IVA", C: "IVA", D: "Precio con IVA" });
      break;
    }
  }
  const values = calculate(cells);
  for (const [a, value] of values)
    if (value.startsWith("#") && value !== cells[a].v)
      invalid("El cambio produce un error de cálculo en " + a + ".");
  for (const [label, a] of Object.entries(labels)) {
    const value = values.get(a) ?? read(a);
    if (!value || value.startsWith("#"))
      invalid("Revisa el valor de " + a + " en la hoja.");
    const n = new Decimal(value);
    if ((label.startsWith("Existencia") || label === "Subtotal") && n.lt(0))
      invalid("El movimiento dejaría una existencia o subtotal negativo.");
    totals[label] =
      label.startsWith("Existencia") || label.startsWith("Acumulado")
        ? n.toFixed()
        : n.toFixed(2);
  }
  const result: CaptureResult = { row, count: items.length || 1, totals };
  return { steps, result };
}

export async function saveCapture(
  auth: AuthenticatedRequest,
  input: Input,
  header: unknown,
) {
  const key = input.preview ? null : z.uuid().parse(header);
  const digest = createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
  const s = await sheet(auth, input.name);
  if (s.revision !== input.revision && key) {
    const { data } = await auth.supabase
      .from("reyquin_edits")
      .select("revision,request_hash,capture_result")
      .eq("actor", auth.user.id)
      .eq("capture_id", key)
      .maybeSingle();
    if (data?.request_hash === digest)
      return { ...data.capture_result, revision: data.revision };
    throw conflict();
  }
  const { steps, result } = prepare(s, input);
  if (input.preview) return result;
  const { data, error } = await auth.supabase.rpc("save_reyquin_capture", {
    p_sheet: input.name,
    p_revision: s.revision,
    p_key: key,
    p_steps: steps,
    p_hash: digest,
    p_result: result,
  });
  if (error) {
    if (error.code === "40001" || error.code === "23505") throw conflict();
    throw new HttpError(
      422,
      "SAVE_FAILED",
      "No se pudo guardar la captura. Revisa la hoja y vuelve a intentar.",
    );
  }
  return { ...result, revision: data };
}
