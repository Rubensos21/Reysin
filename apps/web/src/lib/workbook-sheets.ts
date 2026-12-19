export const sheets = [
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
];

export function workbookPath(params: Record<string, string>) {
  // Vercel dev conserva el signo + en estas consultas. Un + literal ya se codifica como %2B.
  const query = new URLSearchParams(params).toString().replaceAll("+", "%20");
  return "workbook?" + query;
}
