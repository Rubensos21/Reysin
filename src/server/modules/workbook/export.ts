import { createHash } from "node:crypto";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { calculate, columnName, type Cell } from "./calculate.js";
import { names, type Sheet } from "./service.js";
import { HttpError } from "../../errors/http-error.js";
import type { AuthenticatedRequest } from "../../auth/request-auth.js";

type ExportSheet = Sheet & {
  name: string;
  source: string;
  layout: { at: number | null; row: number; style: number | null }[];
};
export interface Snapshot {
  template: string;
  hash: string;
  sheets: ExportSheet[];
}
const mime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export { mime };
const invalid = () =>
  new HttpError(
    422,
    "EXPORT_FAILED",
    "No se pudo validar el libro. Revisa la plantilla y las fórmulas de las hojas.",
  );
function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "&#13;");
}
const addr = (r: number, c: number) => columnName(c + 1) + (r + 1);
const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
function content(cell: Cell, computed?: string) {
  const v = computed ?? cell.v;
  if (!cell.f && cell.t === "s") {
    const safe = cell.v
      .replace(/_x([0-9a-f]{4})_/gi, "_x005F_x$1_")
      .replace(/\p{Cc}/gu, (ch) =>
        "\n\r\t".includes(ch)
          ? ch
          : "_x" + ch.charCodeAt(0).toString(16).padStart(4, "0") + "_",
      );
    return (
      ' t="inlineStr"><is><t xml:space="preserve">' +
      escapeXml(safe) +
      "</t></is></c>"
    );
  }
  // Never emit external references, hyperlinks, macros or unsupported operators.
  if (
    cell.f &&
    (!/^[A-Z0-9()+*/%:.-]+$/.test(cell.f) ||
      (!cell.circular && computed === undefined))
  )
    throw invalid();
  const error = [
    "#VALUE!",
    "#DIV/0!",
    "#REF!",
    "#N/A",
    "#NUM!",
    "#NULL!",
    "#NAME?",
  ].includes(v);
  if (!error && !number.test(v)) throw invalid();
  return (
    (error ? ' t="e">' : ">") +
    (cell.f ? "<f>" + escapeXml(cell.f) + "</f>" : "") +
    "<v>" +
    v +
    "</v></c>"
  );
}
function worksheet(xml: string, s: ExportSheet) {
  const source = new Map<
    number,
    { attrs: string; styles: Map<string, string> }
  >();
  const data = /<sheetData>([\s\S]*?)<\/sheetData>/.exec(xml);
  if (!data) throw invalid();
  for (const [raw] of data[1].matchAll(
    /<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g,
  )) {
    const r = Number(/\br="(\d+)"/.exec(raw)?.[1]);
    const styles = new Map<string, string>();
    for (const [, col, attrs] of raw.matchAll(
      /<c r="([A-Z]+)\d+"([^>]*?)\/?>/g,
    )) {
      styles.set(col, attrs.replace(/ t="[^"]*"/g, ""));
    }
    source.set(r, {
      attrs: raw
        .slice(4, raw.indexOf(">"))
        .replace(/\/$/, "")
        .replace(/ r="\d+"/, ""),
      styles,
    });
  }
  const index = Array.from({ length: s.rows }, (_, i) => i + 1),
    fallback: number[] = Array(s.rows).fill(0);
  for (const item of s.layout) {
    if (item.at) {
      index.splice(item.at - 1, 0, 0);
      fallback.splice(item.at - 1, 0, item.style || index[item.at - 2] || 1);
    }
    if (item.style) fallback[item.row - 1] = item.style;
  }
  const values = calculate(s.cells),
    output: string[] = [];
  for (let r = 1; r <= s.rows; r++) {
    const original = source.get(index[r - 1]);
    const proto = source.get(fallback[r - 1] || (!original ? index[r - 2] : 0));
    const parts: string[] = [];
    for (let c = 1; c <= s.cols; c++) {
      const col = columnName(c),
        a = col + r,
        cell = s.cells[a];
      const style = original?.styles.get(col),
        other = proto?.styles.get(col);
      if (!cell && style === undefined && (original || other === undefined))
        continue;
      let attrs = style ?? other ?? "";
      if (cell?.z === "dd/mm/yyyy") {
        // Blank placeholders may have General format. Reuse an actual date cell from this column.
        const sample =
          s.name === "CARTERA" || s.name === "CORTE DE CAJA"
            ? 3
            : s.name === "CQ" && col === "A"
              ? 14
              : 2;
        attrs = source.get(sample)?.styles.get(col) || other || attrs;
      }
      parts.push(
        '<c r="' +
          a +
          '"' +
          attrs +
          (cell ? content(cell, values.get(a)) : "/>"),
      );
    }
    if (original || parts.length)
      output.push(
        '<row r="' +
          r +
          '"' +
          (original?.attrs ?? proto?.attrs ?? "") +
          ">" +
          parts.join("") +
          "</row>",
      );
  }
  let result = xml
    .replace(data[0], () => "<sheetData>" + output.join("") + "</sheetData>")
    .replace(
      /<dimension ref="[^"]+"\/>/,
      '<dimension ref="A1:' + columnName(s.cols) + s.rows + '"/>',
    );
  if (s.merges.length) {
    const merges =
      '<mergeCells count="' +
      s.merges.length +
      '">' +
      s.merges
        .map(
          ({ s: start, e: end }) =>
            '<mergeCell ref="' +
            addr(start.r, start.c) +
            ":" +
            addr(end.r, end.c) +
            '"/>',
        )
        .join("") +
      "</mergeCells>";
    if (!result.includes("<mergeCells ")) throw invalid();
    result = result.replace(/<mergeCells [^>]*>[\s\S]*?<\/mergeCells>/, merges);
  }
  return result;
}

function moveComments(zip: Record<string, Uint8Array>, id: number, at: number) {
  const path = "xl/comments" + id + ".xml",
    drawing = "xl/drawings/vmlDrawing" + id + ".vml";
  if (!zip[path] || !zip[drawing]) return;
  zip[path] = strToU8(
    strFromU8(zip[path]).replace(/ref="([A-Z]+)(\d+)"/g, (all, col, r) =>
      +r >= at ? 'ref="' + col + (+r + 1) + '"' : all,
    ),
  );
  zip[drawing] = strToU8(
    strFromU8(zip[drawing])
      .replace(/<x:Row>(\d+)<\/x:Row>/g, (all, n) =>
        +n >= at - 1 ? "<x:Row>" + (+n + 1) + "</x:Row>" : all,
      )
      .replace(/<x:Anchor>([^<]+)<\/x:Anchor>/g, (_, list: string) => {
        const parts = list.split(",");
        for (const i of [2, 6])
          if (+parts[i] >= at - 1) parts[i] = String(+parts[i] + 1);
        return "<x:Anchor>" + parts.join(",") + "</x:Anchor>";
      }),
  );
}

export function renderWorkbook(snapshot: Snapshot) {
  const bytes = Buffer.from(snapshot.template, "base64");
  if (
    createHash("sha256").update(bytes).digest("hex") !== snapshot.hash ||
    snapshot.sheets.length !== names.length ||
    !names.every((n) => snapshot.sheets.some((s) => s.name === n))
  )
    throw invalid();
  if (snapshot.sheets.every((s) => s.revision === 1)) return bytes;
  const zip = unzipSync(bytes);
  const workbook = strFromU8(zip["xl/workbook.xml"]);
  const tabs = [
    ...workbook.matchAll(/<sheet name="([^"]+)"[^>]* r:id="([^"]+)"/g),
  ];
  const rels = strFromU8(zip["xl/_rels/workbook.xml.rels"]);
  for (const s of snapshot.sheets) {
    if (s.revision === 1) continue;
    const tab = tabs.find((m) => m[1] === s.source);
    const rel = [...rels.matchAll(/<Relationship [^>]*\/>/g)].find(([tag]) =>
      tag.includes('Id="' + tab?.[2] + '"'),
    );
    const path = "xl/" + (rel?.[0].match(/Target="([^"]+)"/)?.[1] ?? "");
    if (!tab || !zip[path] || !/^xl\/worksheets\/sheet\d+\.xml$/.test(path))
      throw invalid();
    zip[path] = strToU8(worksheet(strFromU8(zip[path]), s));
    if (s.name === "INVENTARIO" || s.name === "CASCO")
      for (const item of s.layout)
        if (item.at) moveComments(zip, s.name === "CASCO" ? 2 : 1, item.at);
  }
  // Expanded formulas and their cached results replace the template's shared formula groups.
  delete zip["xl/calcChain.xml"];
  zip["xl/_rels/workbook.xml.rels"] = strToU8(
    rels.replace(/<Relationship [^>]*calcChain[^>]*\/>/g, ""),
  );
  zip["[Content_Types].xml"] = strToU8(
    strFromU8(zip["[Content_Types].xml"]).replace(
      /<Override [^>]*calcChain[^>]*\/>/g,
      "",
    ),
  );
  return Buffer.from(zipSync(zip, { level: 6 }));
}
export async function downloadWorkbook(auth: AuthenticatedRequest) {
  const { data, error } = await auth.supabase.rpc("reyquin_export_snapshot");
  if (error || !data)
    throw new HttpError(
      503,
      "TEMPLATE_MISSING",
      "No se pudo obtener la plantilla original con las diez hojas.",
    );
  return renderWorkbook(data as Snapshot);
}
