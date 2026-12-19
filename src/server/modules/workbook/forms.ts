import type {
  CaptureForm,
  Choice,
  Field,
} from "../../../../packages/contracts/src/workbook.js";
import { columnName, calculate } from "./calculate.js";
import type { Sheet, names } from "./service.js";
import { Decimal } from "decimal.js";

export type Name = (typeof names)[number];
const field = (
  key: string,
  label: string,
  kind: Field["kind"] = "text",
  optional = false,
  choices?: Choice[],
): Field => ({ key, label, kind, optional, choices });
const pick = (key: string, label: string, choices: Choice[]): Field =>
  field(key, label, "select", false, choices);
const option = (v: string | number, label: string): Choice => ({
  value: String(v),
  label,
});
const amount = (key: string, label: string, optional = false) =>
  field(key, label, "amount", optional);
const date = field("date", "Fecha", "date"),
  folio = field("folio", "Folio"),
  qty = field("quantity", "Cantidad", "quantity"),
  client = field("client", "Cliente"),
  model = field("model", "Modelo o descripción"),
  cost = amount("cost", "Costo unitario"),
  price = amount("price", "Precio unitario"),
  base = amount("base", "Precio sin IVA"),
  stock = amount("stock", "Existencia inicial"),
  value = field("amount", "Importe", "positive");
const form = (
  action: string,
  label: string,
  fields: Field[],
  hint?: string,
  items?: Field[],
): CaptureForm => ({ action, label, fields, hint, items });
export function rows(s: Sheet, start = 2) {
  return Array.from(
    { length: Math.max(0, s.rows - start + 1) },
    (_, i) => i + start,
  );
}
export function firstEntry(s: Sheet, r: number) {
  const label = s.cells["A" + (r + 1)]?.v?.trim().toUpperCase();
  const invoice = s.cells["B" + (r + 1)]?.v?.trim().toUpperCase();
  return r + (label === "FECHA" || invoice === "FACT/NOTA" ? 2 : 1);
}
export function groups(s: Sheet) {
  // Some customers have no column headings. Adjacent merged rows also include separators.
  const merged = new Set(
    s.merges.filter((m) => m.s.c === 0 && m.e.c >= 9).map((m) => m.s.r + 1),
  );
  return rows(s, 1).filter(
    (r) =>
      s.cells["A" + r]?.t === "s" &&
      s.cells["A" + r].v.trim() &&
      (firstEntry(s, r) === r + 2 || (merged.has(r) && !merged.has(r + 1))),
  );
}
export function categories(s: Sheet, start: number) {
  return rows(s, start).filter((r) =>
    /^(LTH|AMERICA|FILTROS|LLANTAS\b.*|ACEITE)$/i.test(
      s.cells["A" + r]?.v?.trim() ?? "",
    ),
  );
}
export function forms(name: Name, s: Sheet): CaptureForm[] {
  const text = (col: string, r: number) => s.cells[col + r]?.v?.trim() || "";
  const all = rows(s);
  function choices(col: string, from = 2, to = s.rows) {
    return all
      .filter((r) => r >= from && r <= to && text(col, r))
      .map((r) => option(r, text(col, r) + " · " + r));
  }
  function suggest(f: Field, col: string) {
    return {
      ...f,
      choices: Array.from(
        new Set(all.map((r) => text(col, r)).filter(Boolean)),
        (v) => option(v, v),
      ),
    };
  }
  function category(start: number) {
    return pick(
      "category",
      "Sección",
      categories(s, start).map((r) => option(r, text("A", r))),
    );
  }
  switch (name) {
    case "INVENTARIO":
    case "CASCO": {
      const cores = name === "CASCO",
        skip = categories(s, 5),
        width = cores ? 3 : 4;
      const periods = Array.from({ length: cores ? 27 : 28 }, (_, i) => {
        const col = (cores ? 2 : 7) + i * width,
          day = text(columnName(col), cores ? 1 : 2);
        return option(col, "Bloque " + (i + 1) + (day ? " · Día " + day : ""));
      });
      const fields = [
        pick(
          "product",
          cores ? "Grupo" : "Producto",
          cores
            ? choices("A", 4, 10)
            : choices("A", 6).filter((c) => !skip.includes(+c.value)),
        ),
        pick("period", "Periodo del Excel", periods),
        qty,
      ];
      if (cores)
        return [form("in", "Entrada", fields), form("out", "Salida", fields)];
      return [
        form("in", "Compra", fields),
        form("out", "Venta", fields),
        form(
          "return",
          "Devolución",
          [
            fields[0],
            pick("period", "Periodo del Excel", periods.slice(1)),
            qty,
          ],
          "El primer bloque del archivo omite las devoluciones en su fórmula de existencia.",
        ),
        form("new", "Nuevo producto", [category(5), model, base, stock]),
      ];
    }
    case "CQ":
      return [
        form("battery", "Registrar batería", [
          date,
          suggest(model, "B"),
          suggest(field("status", "Estado", "text", true), "C"),
        ]),
        form(
          "sale",
          "Registrar venta",
          [
            date,
            folio,
            suggest(client, "G"),
            qty,
            suggest(model, "I"),
            price,
            amount("cost", "Costo"),
          ],
          "En CQ el total copia el precio sin multiplicarlo por la cantidad. La utilidad resta el costo dos veces, como en la hoja original.",
        ),
      ];
    case "CARTERA": {
      const headers = groups(s),
        values = calculate(s.cells);
      const customer = pick(
        "customer",
        "Cliente",
        headers.map((r) => option(r, text("A", r) + " · " + r)),
      );
      const debts: Choice[] = [];
      for (const [i, h] of headers.entries()) {
        for (
          let r = firstEntry(s, h);
          r < (headers[i + 1] ?? s.rows + 1);
          r++
        ) {
          const due = values.get("J" + r);
          if (
            s.cells["C" + r] &&
            due &&
            !due.startsWith("#") &&
            new Decimal(due).gt(0)
          )
            debts.push({
              ...option(
                r,
                (text("B", r) || "Sin folio") +
                  " · Saldo $" +
                  new Decimal(due).toFixed(2) +
                  " · " +
                  r,
              ),
              parent: String(h),
            });
        }
      }
      return [
        form("charge", "Nuevo cargo", [customer, date, folio, value]),
        form("payment", "Registrar abono", [
          customer,
          { ...pick("debt", "Nota pendiente", debts), parent: "customer" },
          date,
          value,
          field("reference", "Referencia", "text", true),
        ]),
        form("customer", "Nuevo cliente", [client]),
      ];
    }
    case "CONSECUTIVO DE NOTAS":
      return [
        form(
          "note",
          "Nueva nota",
          [date, folio, suggest(client, "C")],
          undefined,
          [suggest(model, "E"), qty, price, cost],
        ),
      ];
    case "CORTE DE CAJA": {
      const fields = [
        date,
        field("concept", "Concepto"),
        value,
        ...["Gastos", "VE", "VC", "CQ", "Remisión", "Préstamos"].map(
          (label, i) => field(columnName(i + 3), label, "text", true),
        ),
      ];
      return [
        form("income", "Ingreso", fields),
        form("expense", "Egreso", fields),
      ];
    }
    case "PRECIOS LLANTERAMA": {
      const fields = [
        base,
        amount("core", "Descuento por casco"),
        amount("yuri", "Yuri sin IVA", true),
        amount("factor", "Factor", true),
        amount("ref", "Precio de referencia", true),
      ];
      return [
        form("new", "Nuevo precio", [model, ...fields]),
        form(
          "update",
          "Actualizar precio",
          [pick("product", "Modelo", choices("A")), ...fields],
          "Deja en blanco los campos opcionales para conservar sus valores.",
        ),
      ];
    }
    case "Hoja1":
      return [
        ["lth", "LTH"],
        ["america", "América"],
      ].map(([key, label]) =>
        form(key, label, [
          model,
          amount("first", "Precio 1"),
          amount("second", "Precio 2"),
        ]),
      );
    case "Hoja2":
      return [
        form("filter", "Filtro o aditivo", [
          model,
          amount("total", "Precio con IVA"),
          amount("ref", "Precio de referencia", true),
          amount("stock", "Existencia"),
        ]),
      ];
    case "Hoja3":
      return [
        form("base", "Precio sin IVA", [
          category(1),
          model,
          base,
          amount("stock", "Existencia"),
        ]),
        form("total", "Precio con IVA", [
          category(1),
          model,
          amount("total", "Precio con IVA"),
          amount("stock", "Existencia"),
        ]),
      ];
  }
}
