import { WorkbookCapture, DownloadWorkbook } from "./workbook-capture";
import { useState, type FormEvent } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { apiRequest, fetchCurrentIdentity } from "@/lib/api";
import { Button } from "@/components/ui/button";

import { sheets, workbookPath } from "@/lib/workbook-sheets";
type Kind = "s" | "n" | "formula" | "date" | "blank";
type Cell = {
  v: string;
  t: string;
  text: string;
  f?: string;
  circular?: boolean;
  date?: boolean;
};
type Entry = {
  row: number;
  group: string;
  spans: Record<number, number>;
  cells: (Cell | null)[];
};
type Sheet = {
  rows: number;
  cols: number;
  total: number;
  revision: number;
  columns: { col: string; label: string; kind: Kind }[];
  entries: Entry[];
};
type Field = { kind: Kind; value: string; column: number };
type Editor = {
  row: number;
  revision: number;
  insert?: boolean;
  template?: number;
  source?: Entry;
};
type Change = {
  revision: number;
  edited_at: string;
  inserted_at_row: number | null;
  previous: Record<string, Cell | null>;
  changes: Record<string, Cell>;
};
function EditorForm({
  editor,
  sheet,
  name,
  onClose,
  onSaved,
}: {
  editor: Editor;
  sheet: Sheet;
  name: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Record<number, Field>>({});
  const save = useMutation({
    mutationFn: () =>
      apiRequest("workbook", {
        method: "PATCH",
        body: JSON.stringify({
          name,
          row: editor.row,
          revision: editor.revision,
          template: editor.template,
          insert: editor.insert,
          fields: Object.values(draft),
        }),
      }),
    onSuccess: onSaved,
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }
  return (
    <form className="setup-card workbook-form" onSubmit={submit}>
      <h2>
        {editor.template ? "Agregar registro" : "Editar fila"} {editor.row}
      </h2>
      {editor.template && (
        <p>
          Las fórmulas de la fila {editor.template} se copiarán con sus
          referencias ajustadas.
        </p>
      )}
      <div className="workbook-fields">
        {sheet.columns.map(({ col, label, kind: suggested }, i) => {
          const c = editor.source?.cells[i],
            field = draft[i];
          let kind: Kind = c?.f
            ? "formula"
            : c?.date
              ? "date"
              : c?.t === "n"
                ? "n"
                : c
                  ? "s"
                  : suggested;
          let value = c?.f ?? c?.v ?? "";
          if (kind === "date" && c)
            value = new Date(Date.UTC(1899, 11, 30) + Number(c.v) * 86400000)
              .toISOString()
              .slice(0, 10);
          if (editor.template)
            value = c?.f
              ? c.f.replace(
                  /([A-Z]+)(\d+)/g,
                  (_, letter, row) =>
                    letter + (Number(row) + editor.row - editor.template!),
                )
              : "";
          kind = field?.kind ?? kind;
          value = field?.value ?? value;
          function change(k: Kind, v: string) {
            setDraft((prev) => ({
              ...prev,
              [i]: { column: i + 1, kind: k, value: v },
            }));
          }
          return (
            <fieldset key={col} disabled={!!c?.circular}>
              <legend>
                {col} {label}
              </legend>
              <select
                aria-label={"Tipo " + col}
                value={kind}
                onChange={(e) => change(e.target.value as Kind, "")}
              >
                <option value="s">Texto / folio</option>
                <option value="n">Número</option>
                <option value="date">Fecha</option>
                <option value="formula">Fórmula</option>
                <option value="blank">Vacío</option>
              </select>
              <input
                aria-label={col + " " + label}
                type={kind === "date" ? "date" : "text"}
                disabled={kind === "blank"}
                value={value}
                onChange={(e) => change(kind, e.target.value)}
              />
            </fieldset>
          );
        })}
      </div>
      {save.isError && <p role="alert">{save.error.message}</p>}
      <div>
        <Button disabled={save.isPending || !Object.keys(draft).length}>
          Guardar fila
        </Button>{" "}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
export function WorkbookPage() {
  const { name = "" } = useParams();
  return sheets.includes(name) ? (
    <WorkSheet key={name} name={name} />
  ) : (
    <Link to="/">Volver al inicio</Link>
  );
}
function WorkSheet({ name }: { name: string }) {
  const [mode, setMode] = useState<"capture" | "sheet">("capture");
  const [search, setSearch] = useState(""),
    [column, setColumn] = useState(0),
    [page, setPage] = useState(1),
    [history, setHistory] = useState(false),
    [editor, setEditor] = useState<Editor | null>(null);
  const cache = useQueryClient(),
    identity = useQuery({
      queryKey: ["identity"],
      queryFn: fetchCurrentIdentity,
    });
  const canEdit = identity.data?.permissions.includes("workbook.edit");
  const capture = canEdit && mode === "capture";
  const path = workbookPath({
    name,
    page: String(page),
    column: String(column),
    search,
  });
  const query = useQuery({
    enabled: !capture && !history,
    queryKey: ["workbook", name, page, column, search],
    queryFn: () => apiRequest<Sheet>(path),
  });
  const changes = useQuery({
    queryKey: ["workbook", name, "history", page],
    enabled: history,
    queryFn: () =>
      apiRequest<{ history: Change[] }>(
        workbookPath({ name, page: String(page), history: "yes" }),
      ),
  });
  const s = query.data;
  function open(row: Entry, add: boolean, insert = false) {
    if (s)
      setEditor({
        row: add ? (insert ? row.row + 1 : s.rows + 1) : row.row,
        insert,
        revision: s.revision,
        template: add ? row.row : undefined,
        source: row,
      });
  }
  return (
    <div className="page-content">
      <h1>{name}</h1>
      <div className="table-toolbar book-toolbar">
        {canEdit && (
          <Button
            variant={capture ? "default" : "outline"}
            onClick={() => {
              setMode("capture");
              setHistory(false);
              setEditor(null);
            }}
          >
            Captura
          </Button>
        )}
        <Button
          variant={!capture && !history ? "default" : "outline"}
          onClick={() => {
            setMode("sheet");
            setHistory(false);
          }}
        >
          Ver hoja
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setMode("sheet");
            setHistory(!history);
            setPage(1);
            setEditor(null);
          }}
        >
          {history ? "Volver a la hoja" : "Historial de cambios"}
        </Button>
        <DownloadWorkbook />
      </div>
      {capture ? (
        <WorkbookCapture
          name={name}
          showRow={(r) => {
            setSearch("");
            setColumn(0);
            setPage(Math.ceil(r / 25));
            setMode("sheet");
          }}
        />
      ) : history ? (
        <>
          {changes.isError && <p role="alert">{changes.error.message}</p>}
          {changes.data?.history.map((h) => (
            <details key={h.revision}>
              <summary>
                {new Date(h.edited_at).toLocaleString("es-MX")} · cambio{" "}
                {h.revision}{" "}
                {h.inserted_at_row &&
                  " · Inserción en fila " + h.inserted_at_row}
              </summary>
              {Object.entries(h.changes).map(([a, c]) => (
                <p key={a}>
                  {a} · {h.previous[a]?.f ?? h.previous[a]?.v ?? "Vacío"} →{" "}
                  {c.f ?? c.v}
                </p>
              ))}
            </details>
          ))}
          {changes.data?.history.length === 0 && (
            <p>Sin cambios registrados en esta página.</p>
          )}
        </>
      ) : (
        <>
          {query.isPending && <p>Cargando hoja…</p>}
          {query.isError && <p role="alert">{query.error.message}</p>}
          <div className="table-toolbar">
            <label>
              Buscar{" "}
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </label>{" "}
            <label>
              Columna{" "}
              <select
                value={column}
                onChange={(e) => {
                  setColumn(Number(e.target.value));
                  setPage(1);
                }}
              >
                <option value={0}>Todas</option>
                {s?.columns.map((c, i) => (
                  <option value={i + 1} key={c.col}>
                    {c.col} {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {s && editor && (
            <EditorForm
              key={editor.row + "-" + editor.template}
              name={name}
              editor={editor}
              sheet={s}
              onClose={() => setEditor(null)}
              onSaved={() => {
                setEditor(null);
                void cache.invalidateQueries({ queryKey: ["workbook", name] });
              }}
            />
          )}
          {s && (
            <>
              <p>
                {s.total} filas · Página {page} de{" "}
                {Math.max(1, Math.ceil(s.total / 25))}
              </p>
              <div className="table-wrap workbook-grid">
                <table>
                  <thead>
                    <tr>
                      <th>Fila</th>
                      {s.columns.map((c) => (
                        <th key={c.col}>
                          {c.col}
                          <br />
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {s.entries.map((r) => (
                      <tr key={r.row}>
                        <th>
                          {r.row} {r.group && <small>{r.group}</small>}{" "}
                          {canEdit && (
                            <>
                              {r.row < s.rows && (
                                <button onClick={() => open(r, true, true)}>
                                  Insertar debajo
                                </button>
                              )}{" "}
                              <button onClick={() => open(r, false)}>
                                Editar
                              </button>{" "}
                              <button
                                title="Agregar al final usando las fórmulas de esta fila"
                                onClick={() => open(r, true)}
                              >
                                Agregar al final
                              </button>
                            </>
                          )}
                        </th>
                        {r.cells.map((c, i) =>
                          Object.entries(r.spans).some(
                            ([start, width]) =>
                              Number(start) < i && i < Number(start) + width,
                          ) ? null : (
                            <td
                              colSpan={r.spans[i] ?? 1}
                              key={i}
                              title={c?.f ? "=" + c.f : undefined}
                            >
                              {c?.text}
                              {c?.circular && (
                                <small>
                                  Referencia circular · valor del Excel
                                </small>
                              )}
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
      {!capture && (
        <div className="table-toolbar">
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </Button>{" "}
          <Button
            variant="outline"
            disabled={
              history
                ? (changes.data?.history.length ?? 0) < 20
                : page * 25 >= (s?.total ?? 0)
            }
            onClick={() => setPage(page + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}
