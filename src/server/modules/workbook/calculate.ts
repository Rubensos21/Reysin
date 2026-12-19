import { Decimal } from "decimal.js";

export type Cell = {
  v: string;
  t: "n" | "s" | "e";
  circular?: boolean;
  f?: string;
  z?: string;
  w?: string;
};
export type Cells = Record<string, Cell>;
const D = Decimal.clone({ precision: 32 });
export function columnName(index: number): string {
  let result = "";
  for (let n = index; n > 0; n = Math.floor((n - 1) / 26))
    result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  return result;
}

// The source workbook uses arithmetic, percentages and vertical SUM ranges.
export function calculate(cells: Cells) {
  const results = new Map<string, string>();
  const visiting = new Set<string>();
  function value(address: string): string {
    if (results.has(address)) return results.get(address)!;
    const cell = cells[address];
    if (!cell) return "0";
    if (!cell.f || cell.circular) return cell.v === "" ? "0" : cell.v;
    if (visiting.has(address)) throw Error("#CYCLE!");
    visiting.add(address);
    let result: string;
    try {
      const tokens =
        cell.f.match(/SUM|[A-Z]+[1-9]\d*|\d+(?:\.\d+)?|[()+*/%:-]/g) ?? [];
      if (tokens.join("") !== cell.f || tokens.length > 500)
        throw Error("#FORMULA!");
      let i = 0;
      function atom(): Decimal {
        const token = tokens[i++];
        let n: Decimal;
        if (token === "+" || token === "-") {
          n = atom();
          return token === "-" ? n.neg() : n;
        }
        if (token === "SUM") {
          const [open, first, colon, last, close] = tokens.slice(i, i + 5);
          i += 5;
          const a = /^([A-Z]+)(\d+)$/.exec(first),
            b = /^([A-Z]+)(\d+)$/.exec(last);
          if (
            open !== "(" ||
            colon !== ":" ||
            close !== ")" ||
            !a ||
            !b ||
            a[1] !== b[1] ||
            +b[2] > 5000 ||
            +b[2] < +a[2]
          )
            throw Error("#FORMULA!");
          n = new D(0);
          for (let r = +a[2]; r <= +b[2]; r++) {
            const addr = a[1] + r;
            if (cells[addr]?.t !== "s" || cells[addr]?.f)
              n = n.plus(numeric(value(addr)));
          }
        } else if (token === "(") {
          n = sum();
          if (tokens[i++] !== ")") throw Error("#FORMULA!");
        } else if (/^[A-Z]+\d+$/.test(token ?? "")) n = numeric(value(token));
        else if (/^\d+(?:\.\d+)?$/.test(token ?? "")) n = new D(token);
        else throw Error("#FORMULA!");
        while (tokens[i] === "%") {
          i++;
          n = n.div(100);
        }
        return n;
      }
      function product() {
        let n = atom();
        while (tokens[i] === "*" || tokens[i] === "/") {
          const op = tokens[i++],
            b = atom();
          if (op === "/" && b.isZero()) throw Error("#DIV/0!");
          n = op === "*" ? n.mul(b) : n.div(b);
        }
        return n;
      }
      function sum() {
        let n = product();
        while (tokens[i] === "+" || tokens[i] === "-") {
          const op = tokens[i++],
            b = product();
          n = op === "+" ? n.plus(b) : n.minus(b);
        }
        return n;
      }
      result = sum().toString();
      if (i !== tokens.length) throw Error("#FORMULA!");
    } catch (error) {
      result =
        error instanceof Error && error.message.startsWith("#")
          ? error.message
          : "#VALUE!";
    }
    visiting.delete(address);
    results.set(address, result);
    return result;
  }
  for (const address of Object.keys(cells))
    if (cells[address].f) value(address);
  return results;
}
function numeric(text: string) {
  if (text.startsWith("#")) throw Error(text);
  if (!text.trim()) throw Error("#VALUE!");
  return new D(text);
}
