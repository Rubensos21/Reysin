import { describe, it, expect } from "vitest";
import { calculate, type Cells } from "./calculate.js";
describe("fórmulas del libro Reyquin", () => {
  it("conserva el descuento de casco, la precedencia y el IVA con precisión decimal", () => {
    const cells: Cells = {
      B2: { t: "n", v: "1500.10" },
      C2: { t: "n", f: "B2*35%", v: "" },
      D2: { t: "n", f: "B2-C2", v: "" },
      E2: { t: "n", f: "D2*7%", v: "" },
      F2: { t: "n", f: "D2-E2", v: "" },
      G2: { t: "n", v: "30" },
      H2: { t: "n", f: "F2-G2", v: "" },
      J2: { t: "n", f: "H2+H2*16%", v: "" },
    };
    expect(calculate(cells).get("J2")).toBe("1017.100122");
  });
  it("suma rangos sin contar texto, y resuelve abonos de filas posteriores", () => {
    const cells: Cells = {
      C2: { t: "n", v: "149.99" },
      F3: { t: "n", v: "40" },
      J2: { t: "n", f: "C2-F2-F3", v: "" },
      J3: { t: "s", v: "Pagado" },
      J4: { t: "n", f: "SUM(J2:J3)", v: "" },
    };
    expect(calculate(cells).get("J4")).toBe("109.99");
  });
  it("distingue un ciclo de un valor histórico conservado", () => {
    const pair: Cells = {
      B1: { t: "n", v: "100", f: "D1/1.16" },
      D1: { t: "n", v: "116", f: "B1*1.16" },
    };
    expect(calculate(pair).get("B1")).toBe("#CYCLE!");
    pair.B1.circular = true;
    expect(calculate(pair).get("D1")).toBe("116");
  });
});
