import fs from "node:fs";
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { Decimal } from "decimal.js";
import { calculate } from "../src/server/modules/workbook/calculate.ts";
const [file, sqlFile] = process.argv.slice(2);
if (!file)
  throw Error(
    "Indica la ruta del Excel. Opcionalmente indica un archivo SQL privado para la carga.",
  );
const bytes = fs.readFileSync(file),
  hash = createHash("sha256").update(bytes).digest("hex");
const wb = XLSX.read(bytes, {
  type: "buffer",
  cellNF: true,
  sheetStubs: false,
});
const sheets = [
  "INVETARIO",
  "CQ",
  "CARTERA",
  "CASCO",
  "CONSECUTIVO DE NOTAS",
  "CORTE DE CAJA",
  "PRECIOS LLANTERAMA",
  "Hoja1",
  "Hoja2",
  "Hoja3",
];
if (
  wb.SheetNames.length !== 10 ||
  sheets.some((n) => !wb.Sheets[n]) ||
  wb.Workbook?.WBProps?.date1904
)
  throw Error("Estructura del libro distinta a la esperada.");
const records = [];
for (const source of sheets) {
  const sheet = wb.Sheets[source],
    cells = {};
  for (const [addr, c] of Object.entries(sheet)) {
    if (addr.startsWith("!") || c.t === "z") continue;
    if (!["n", "e", "s"].includes(c.t))
      throw Error("Tipo desconocido en " + source + "!" + addr);
    cells[addr] = {
      t: c.t,
      v: c.t === "e" ? c.w : String(c.v),
      w: c.w,
      z: c.z,
      f: c.f,
    };
  }
  let errors = 0;
  const circular = [...calculate(cells)].filter(
    ([, result]) => result === "#CYCLE!",
  );
  for (const [addr] of circular) {
    if (source !== "INVETARIO" || !/^[BCD][0-9]+$/.test(addr)) continue;
    cells[addr].circular = true;
  }
  if (circular.length)
    console.log(
      source,
      circular.length,
      "celdas afectadas por referencias circulares. Se conservan los valores originales del ciclo.",
    );
  for (const [a, v] of calculate(cells)) {
    const c = cells[a];
    if (c.t === "e" && v === c.v) {
      errors++;
      continue;
    }
    if (
      c.t !== "n" ||
      v.startsWith("#") ||
      new Decimal(v)
        .minus(c.v)
        .abs()
        .gt(Decimal.max("0.000000001", new Decimal(c.v).abs().mul("1e-12")))
    )
      throw Error(
        "Resultado diferente en " +
          source +
          "!" +
          a +
          " (" +
          v +
          " / " +
          c.v +
          ")",
      );
  }
  const bounds = XLSX.utils.decode_range(sheet["!ref"]);
  records.push({
    name: source === "INVETARIO" ? "INVENTARIO" : source,
    source,
    rows: bounds.e.r + 1,
    cols: bounds.e.c + 1,
    merges: sheet["!merges"] ?? [],
    cells,
    hash,
  });
  console.log(
    source,
    Object.keys(cells).length,
    "celdas,",
    calculate(cells).size,
    "fórmulas,",
    errors,
    "errores conservados",
  );
}
if (sqlFile) {
  const json = JSON.stringify(records);
  const delimiter = "$reyquin_" + hash + "$";
  if (json.includes(delimiter)) throw Error("Delimitador inválido.");
  fs.writeFileSync(
    sqlFile,
    `begin;
 lock table public.reyquin_sheets in share row exclusive mode;
 do $$ begin if exists(select from public.reyquin_sheets where hash <> '${hash}') then raise exception 'Ya existe otro libro'; end if; end $$;
 insert into public.reyquin_sheets(name,source,rows,cols,merges,cells,hash)
 select name,source,rows,cols,merges,cells,hash from jsonb_to_recordset(${delimiter}${json}${delimiter}::jsonb)
 as x(name text,source text,rows integer,cols integer,merges jsonb,cells jsonb,hash text)
 on conflict(name) do nothing;
 commit;`,
    { flag: "wx", mode: 0o600 },
  );
}
