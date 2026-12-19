import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { FileSpreadsheet, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";

interface PreviewRow {
  sourceSheet: string;
  sourceRow: number;
  sourceBlock?: string;
  candidateSku: string | null;
  sourceName: string;
  sourceCells: Record<
    string,
    { value: string | number | boolean | null; formula?: string }
  >;
  existingProductName: string | null;
  duplicateInFile: boolean;
  possibleCodeAlias: boolean;
  warnings: string[];
}

interface ImportPreview {
  fileName: string;
  sha256: string;
  previewedAt: string;
  sourceSheets: string[];
  ignoredSheets: string[];
  rows: PreviewRow[];
  summary: {
    rows: number;
    rowsWithCandidateSku: number;
    missingSku: number;
    duplicateSkuGroups: number;
    possibleAliasGroups: number;
    matchesExistingProducts: number;
    rowsNeedingMapping: number;
  };
}

const maxFileBytes = 2 * 1024 * 1024;
const rowsPerPage = 50;

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(
      String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)),
    );
  }
  return btoa(chunks.join(""));
}

function sourceSummary(row: PreviewRow): string {
  return Object.entries(row.sourceCells)
    .map(([address, cell]) => {
      const value = cell.value === null ? "vacío" : String(cell.value);
      return `${address}: ${cell.formula ? `=${cell.formula} → ` : ""}${value}`;
    })
    .join(" · ");
}

export function CatalogImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const preview = useMutation({
    mutationFn: async (selectedFile: File) => {
      const fileBase64 = toBase64(await selectedFile.arrayBuffer());
      const response = await apiRequest<{ preview: ImportPreview }>(
        "catalog/import-preview",
        {
          method: "POST",
          body: JSON.stringify({
            fileName: selectedFile.name,
            fileBase64,
          }),
        },
      );
      return response.preview;
    },
  });

  const filteredRows = useMemo(() => {
    const rows = preview.data?.rows ?? [];
    const term = search.trim().toLocaleLowerCase("es-MX");
    if (!term) return rows;
    return rows.filter((row) =>
      [row.sourceSheet, row.sourceBlock, row.candidateSku, row.sourceName]
        .filter(Boolean)
        .some((value) => value?.toLocaleLowerCase("es-MX").includes(term)),
    );
  }, [preview.data?.rows, search]);
  const visibleRows = filteredRows.slice(
    page * rowsPerPage,
    (page + 1) * rowsPerPage,
  );

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    setFile(selected);
    setSearch("");
    setPage(0);
    preview.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (file) preview.mutate(file);
  }

  return (
    <div className="page-content">
      <span className="eyebrow">MIGRACIÓN CONTROLADA</span>
      <h1>Vista previa de catálogos</h1>
      <p className="page-lede">
        Revisa los productos detectados en las hojas de inventario y precios.
        Este proceso solo analiza el archivo y consulta posibles coincidencias;
        no crea ni modifica registros.
      </p>

      <form className="import-upload" onSubmit={submit}>
        <label className="import-file-field">
          Archivo Excel (.xlsx)
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={chooseFile}
          />
        </label>
        <span className="muted-copy">
          Máximo 2 MiB. Se procesan INVETARIO, Hoja1, Hoja2 y Hoja3.
        </span>
        <Button
          type="submit"
          disabled={!file || file.size > maxFileBytes || preview.isPending}
        >
          {preview.isPending ? (
            <FileSpreadsheet className="spin" size={16} />
          ) : (
            <Upload size={16} />
          )}
          {preview.isPending ? "Analizando…" : "Generar vista previa"}
        </Button>
      </form>

      {file && !preview.data && !preview.isError && (
        <div className="notice">
          Archivo seleccionado: <strong>{file.name}</strong> ·{" "}
          {(file.size / 1024).toFixed(0)} KiB
        </div>
      )}
      {file && file.size > maxFileBytes && (
        <div className="notice notice-error" role="alert">
          El archivo supera el límite de 2 MiB. Selecciona una versión más
          pequeña.
        </div>
      )}
      {preview.isError && (
        <div className="notice notice-error" role="alert">
          {preview.error.message}
        </div>
      )}

      {preview.data && (
        <>
          <div className="notice notice-warning import-warning">
            <strong>Vista previa solamente.</strong> Todas las filas requieren
            mapeo de categoría, unidad y seguimiento. Las cantidades y precios
            se muestran como datos de origen y no se aplican al sistema.
          </div>

          <div
            className="import-summary"
            aria-label="Resumen de la vista previa"
          >
            <div>
              <strong>{preview.data.summary.rows}</strong>
              <span>filas detectadas</span>
            </div>
            <div>
              <strong>{preview.data.summary.rowsWithCandidateSku}</strong>
              <span>con posible SKU</span>
            </div>
            <div>
              <strong>{preview.data.summary.missingSku}</strong>
              <span>sin SKU claro</span>
            </div>
            <div>
              <strong>{preview.data.summary.duplicateSkuGroups}</strong>
              <span>SKU repetidos</span>
            </div>
            <div>
              <strong>{preview.data.summary.possibleAliasGroups}</strong>
              <span>códigos parecidos</span>
            </div>
            <div>
              <strong>{preview.data.summary.matchesExistingProducts}</strong>
              <span>ya en catálogo</span>
            </div>
          </div>

          <div className="import-source-meta">
            <p>
              <strong>Hojas revisadas:</strong>{" "}
              {preview.data.sourceSheets.join(", ")}
            </p>
            {preview.data.ignoredSheets.length > 0 && (
              <p>
                <strong>Hojas fuera de esta etapa:</strong>{" "}
                {preview.data.ignoredSheets.join(", ")}
              </p>
            )}
            <p className="hash-line">
              <strong>SHA-256:</strong> {preview.data.sha256}
            </p>
          </div>

          <div className="section-heading">
            <h2>Filas encontradas</h2>
            <span>{filteredRows.length} REGISTROS</span>
          </div>
          <div className="table-toolbar">
            <label className="search-field">
              <Search size={16} />
              <input
                aria-label="Buscar en filas detectadas"
                placeholder="Buscar hoja, SKU o producto"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(0);
                }}
              />
            </label>
          </div>
          {visibleRows.length === 0 ? (
            <div className="empty-state">No hay filas con esos criterios.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Origen</th>
                    <th>SKU posible</th>
                    <th>Nombre de origen</th>
                    <th>Campos y fórmulas</th>
                    <th>Revisión requerida</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <tr
                      key={`${row.sourceSheet}-${row.sourceRow}-${row.sourceBlock ?? ""}`}
                    >
                      <td className="code-cell">
                        {row.sourceSheet}!{row.sourceRow}
                        {row.sourceBlock && <small>{row.sourceBlock}</small>}
                      </td>
                      <td>{row.candidateSku ?? "Sin determinar"}</td>
                      <td>{row.sourceName}</td>
                      <td className="source-values">{sourceSummary(row)}</td>
                      <td>
                        {row.existingProductName && (
                          <small>
                            Ya existe como: {row.existingProductName}
                          </small>
                        )}
                        <ul className="import-warning-list">
                          {row.warnings.map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {filteredRows.length > rowsPerPage && (
            <div className="import-pagination">
              <Button
                type="button"
                variant="outline"
                disabled={page === 0}
                onClick={() => setPage((current) => current - 1)}
              >
                Anterior
              </Button>
              <span>
                Página {page + 1} de{" "}
                {Math.ceil(filteredRows.length / rowsPerPage)}
              </span>
              <Button
                type="button"
                variant="outline"
                disabled={(page + 1) * rowsPerPage >= filteredRows.length}
                onClick={() => setPage((current) => current + 1)}
              >
                Siguiente
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
