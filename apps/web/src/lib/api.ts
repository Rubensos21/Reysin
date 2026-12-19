import { z } from "zod";
import { supabase } from "./supabase";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "/api/v1";

const identitySchema = z.object({
  user: z.object({
    id: z.string().uuid(),
    email: z.string().email().nullable(),
  }),
  profile: z
    .object({ id: z.string().uuid(), fullName: z.string().nullable() })
    .nullable(),
  roles: z.array(
    z.object({ id: z.string().uuid(), code: z.string(), name: z.string() }),
  ),
  permissions: z.array(z.string()),
});

export type CurrentIdentity = z.infer<typeof identitySchema>;

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  download = false,
): Promise<T> {
  if (!supabase) throw new Error("Supabase no está configurado.");
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session)
    throw new Error("La sesión ya no está disponible. Inicia sesión otra vez.");

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${data.session.access_token}`);
  if (init.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");

  const response = await fetch(`${apiBaseUrl}/${path.replace(/^\//, "")}`, {
    ...init,
    headers,
  });
  if (response.status === 401) await supabase.auth.signOut();

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (download && response.ok && contentType.includes("spreadsheetml.sheet"))
    return (await response.blob()) as T;
  if (!contentType.includes("application/json")) {
    throw new ApiRequestError(
      import.meta.env.DEV
        ? "La API no respondió con JSON. Inicia la aplicación con `pnpm dev:vercel` para habilitar las funciones locales."
        : "El servidor devolvió una respuesta no válida. Inténtalo de nuevo más tarde.",
      response.status,
      "INVALID_API_RESPONSE",
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiRequestError(
      "La API devolvió JSON inválido. Inténtalo de nuevo más tarde.",
      response.status,
      "INVALID_API_RESPONSE",
    );
  }

  if (!response.ok) {
    const failure = z
      .object({ error: z.object({ code: z.string(), message: z.string() }) })
      .safeParse(body);
    throw new ApiRequestError(
      failure.success
        ? failure.data.error.message
        : "La solicitud no se pudo completar.",
      response.status,
      failure.success ? failure.data.error.code : "REQUEST_FAILED",
    );
  }
  return body as T;
}

export async function fetchCurrentIdentity(): Promise<CurrentIdentity> {
  return identitySchema.parse(await apiRequest<unknown>("auth/me"));
}
