import { useEffect, useId, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Download,
  Plus,
  Save,
  Trash2,
  Calculator,
  LoaderCircle,
} from "lucide-react";
import { workbookPath } from "@/lib/workbook-sheets";
import { apiRequest, ApiRequestError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import type {
  CaptureConfig,
  CaptureForm,
  CaptureResult,
  Field,
} from "../../../../packages/contracts/src/workbook";
import "./workbook-capture.css";

type RequestProps = { request?: typeof apiRequest };
export function DownloadWorkbook({ request = apiRequest }: RequestProps) {
  const download = useMutation({
    mutationFn: async () => {
      const blob = await request<Blob>("workbook?view=export", {}, true);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "INVENTARIO REYQUIN " + today() + ".xlsx";
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    },
  });
  return (
    <div className="book-download">
      <Button
        variant="outline"
        onClick={() => download.mutate()}
        disabled={download.isPending}
        aria-busy={download.isPending}
      >
        {download.isPending ? (
          <LoaderCircle className="spin" aria-hidden />
        ) : (
          <Download aria-hidden />
        )}
        {download.isPending ? "Preparando libro…" : "Descargar Excel"}
      </Button>
      <span className="sr-only" role="status">
        {download.isSuccess ? "Descarga del Excel iniciada." : ""}
      </span>
      {download.isError && <p role="alert">{download.error.message}</p>}
    </div>
  );
}
function today() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Mexico_City",
  }).format(new Date());
}
type Values = Record<string, string>;
type Draft = { values: Values; items: Values[] };
function defaults(fields: Field[]) {
  return Object.fromEntries(
    fields.map((f) => [
      f.key,
      f.kind === "date" ? today() : f.kind === "quantity" ? "1" : "",
    ]),
  ) as Values;
}
function complete(fields: Field[], values: Partial<Values>) {
  return fields.every((f) => f.optional || values[f.key]?.trim());
}
function Summary({ data, pending }: { data: CaptureResult; pending: boolean }) {
  return (
    <dl aria-hidden={pending}>
      {Object.entries(data.totals).map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{pending ? "—" : value.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}</dd>
        </div>
      ))}
    </dl>
  );
}

function EntryForm({
  request = apiRequest,
  name,
  form,
  revision,
  onSaved,
  onReload,
}: {
  name: string;
  form: CaptureForm;
  revision: number;
  onSaved: (data: CaptureResult) => void;
  onReload: () => void;
} & RequestProps) {
  const uid = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const { register, control, handleSubmit, setValue } = useForm<Draft>({
    defaultValues: {
      values: defaults(form.fields),
      items: form.items ? [defaults(form.items)] : [],
    },
  });
  const lines = useFieldArray({ control, name: "items" });
  const draft = useWatch({ control });
  const fields = draft.values ?? {};
  const ready =
    complete(form.fields, fields) &&
    (!form.items ||
      (!!draft.items?.length &&
        draft.items.every((v) => complete(form.items!, v))));
  const body = ready
    ? JSON.stringify({
        name,
        revision,
        action: form.action,
        values: fields,
        items: draft.items ?? [],
      })
    : "";
  const [preview, setPreview] = useState<{
    body: string;
    data?: CaptureResult;
    error?: Error;
  }>();
  const current = body && body === preview?.body ? preview : undefined;
  const attempt = useRef<{ body: string; key: string } | null>(null);
  useEffect(() => {
    if (!body) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      request<CaptureResult>("workbook", {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({ ...JSON.parse(body), preview: true }),
      })
        .then((data) => {
          if (!controller.signal.aborted) setPreview({ body, data });
        })
        .catch((error: Error) => {
          if (!controller.signal.aborted) setPreview({ body, error });
        });
    }, 380);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [body, request]);
  const save = useMutation({
    mutationFn: async (payload: string) => {
      if (attempt.current?.body !== payload)
        attempt.current = { body: payload, key: crypto.randomUUID() };
      return request<CaptureResult>("workbook", {
        method: "POST",
        headers: { "Idempotency-Key": attempt.current.key },
        body: JSON.stringify({ ...JSON.parse(payload), preview: false }),
      });
    },
    onSuccess: onSaved,
    retry: false,
  });
  const error =
    save.variables === body && save.error ? save.error : current?.error;
  const stale = error instanceof ApiRequestError && error.status === 409;
  function input(f: Field, index?: number) {
    const path =
      index === undefined
        ? (`values.${f.key}` as const)
        : (`items.${index}.${f.key}` as const);
    const id = uid + path;
    const choices = f.choices?.filter(
      (c) => !f.parent || c.parent === fields[f.parent],
    );
    const child = form.fields.find((d) => d.parent === f.key);
    const options = register(path, {
      onChange: () => {
        if (child) setValue(`values.${child.key}`, "");
      },
    });
    const numeric =
      f.kind === "quantity" || f.kind === "amount" || f.kind === "positive";
    return (
      <label className="capture-field" key={f.key} htmlFor={id}>
        <span>
          {f.label}
          {f.optional && <small> Opcional</small>}
        </span>
        {f.kind === "select" ? (
          <select
            id={id}
            {...options}
            required={!f.optional}
            disabled={!!f.parent && !fields[f.parent]}
          >
            <option value="">
              {f.parent && !fields[f.parent]
                ? "Elige primero un cliente"
                : choices?.length
                  ? "Seleccionar…"
                  : "Sin registros disponibles"}
            </option>
            {choices?.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        ) : (
          <>
            <input
              id={id}
              {...options}
              type={f.kind === "date" ? "date" : "text"}
              inputMode={
                numeric
                  ? f.kind === "quantity"
                    ? "numeric"
                    : "decimal"
                  : undefined
              }
              maxLength={180}
              required={!f.optional}
              list={choices?.length ? id + "-list" : undefined}
              placeholder={numeric ? "0" : undefined}
            />
            {choices?.length ? (
              <datalist id={id + "-list"}>
                {choices.map((c) => (
                  <option key={c.value} value={c.value} />
                ))}
              </datalist>
            ) : null}
          </>
        )}
      </label>
    );
  }
  return (
    <form
      className="capture-grid"
      onSubmit={handleSubmit(() => {
        if (current?.data && !save.isPending && !stale) save.mutate(body);
      })}
    >
      <fieldset
        className="capture-panel"
        disabled={save.isPending || save.isSuccess}
      >
        <h2>{form.label}</h2>
        {form.hint && <p className="capture-hint">{form.hint}</p>}
        <div className="capture-fields">{form.fields.map((f) => input(f))}</div>
        {form.items && (
          <div className="capture-lines">
            {lines.fields.map((line, i) => (
              <fieldset key={line.id}>
                <legend>Producto {i + 1}</legend>
                <div className="capture-fields">
                  {form.items!.map((f) => input(f, i))}
                </div>
                {lines.fields.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      lines.remove(i);
                      addButton.current?.focus();
                    }}
                  >
                    <Trash2 /> Quitar producto {i + 1}
                  </Button>
                )}
              </fieldset>
            ))}
            <Button
              type="button"
              variant="outline"
              ref={addButton}
              disabled={lines.fields.length >= 25}
              onClick={() => lines.append(defaults(form.items!))}
            >
              <Plus />
              Agregar producto
            </Button>
          </div>
        )}
      </fieldset>
      <section
        className="capture-panel capture-summary"
        aria-labelledby={uid + "-summary"}
      >
        <h2 id={uid + "-summary"}>
          <Calculator size={18} aria-hidden />
          Resumen
        </h2>
        <div role="status" aria-atomic="true" className="capture-preview">
          {error ? (
            <p role="alert">{error.message}</p>
          ) : current?.data ? (
            <>
              <Summary data={current.data} pending={false} />
              <p>
                {current.data.count > 1
                  ? current.data.count + " productos en la nota"
                  : "Registro listo para guardar"}
              </p>
            </>
          ) : (
            <>
              {preview?.data && <Summary data={preview.data} pending />}
              <p>
                {ready
                  ? "Calculando…"
                  : "Completa los campos para revisar la captura."}
              </p>
            </>
          )}
        </div>
        {stale ? (
          <Button type="button" variant="outline" onClick={onReload}>
            Actualizar formulario
          </Button>
        ) : (
          <Button
            type="submit"
            disabled={!current?.data || save.isPending || save.isSuccess}
            aria-busy={save.isPending}
          >
            {save.isPending ? (
              <LoaderCircle className="spin" aria-hidden />
            ) : save.isSuccess ? (
              <CheckCircle2 aria-hidden />
            ) : (
              <Save aria-hidden />
            )}
            {save.isPending
              ? "Guardando…"
              : save.isSuccess
                ? "Guardado"
                : "Guardar"}
          </Button>
        )}
      </section>
    </form>
  );
}

export function WorkbookCapture({
  request = apiRequest,
  name,
  showRow,
}: {
  name: string;
  showRow: (r: number) => void;
} & RequestProps) {
  const cache = useQueryClient();
  const config = useQuery({
    queryKey: ["workbook", name, "forms"],
    queryFn: () =>
      request<CaptureConfig>(workbookPath({ name, view: "capture" })),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [action, setAction] = useState("");
  const [saved, setSaved] = useState<CaptureResult>();
  if (config.isError) return <p role="alert">{config.error.message}</p>;
  if (!config.data) return <p>Cargando formulario…</p>;
  const { forms, revision } = config.data;
  const form = forms.find((f) => f.action === action) ?? forms[0];
  return (
    <div className="capture-wrap">
      {forms.length > 1 && (
        <div
          className="capture-actions"
          role="group"
          aria-label="Tipo de registro"
        >
          {forms.map((f) => (
            <button
              type="button"
              key={f.action}
              aria-pressed={form === f}
              onClick={() => {
                setAction(f.action);
                setSaved(undefined);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
      {saved && (
        <div role="status" className="capture-success">
          <CheckCircle2 size={18} />
          Guardado en {name},{" "}
          {saved.count > 1
            ? "filas " + saved.row + " a " + (saved.row + saved.count - 1)
            : "fila " + saved.row}
          .{" "}
          <Button variant="link" onClick={() => showRow(saved.row)}>
            Ver en la hoja
          </Button>
        </div>
      )}
      <EntryForm
        request={request}
        key={form.action + "-" + revision}
        name={name}
        form={form}
        revision={revision}
        onReload={() => void config.refetch()}
        onSaved={(data) => {
          setSaved(data);
          void cache.invalidateQueries({ queryKey: ["workbook", name] });
        }}
      />
    </div>
  );
}
