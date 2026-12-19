import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import type { VercelRequest } from "@vercel/node";
import { getServerEnvironment } from "../config/environment.js";
import { HttpError } from "../errors/http-error.js";

export interface AuthenticatedRequest {
  user: User;
  supabase: SupabaseClient;
}

export function parseBearerToken(
  authorization: string | string[] | undefined,
): string {
  const match =
    typeof authorization === "string"
      ? authorization.match(/^Bearer\s+([^\s]+)$/i)
      : null;
  if (!match)
    throw new HttpError(
      401,
      "UNAUTHENTICATED",
      "Se requiere una sesión válida.",
    );
  return match[1];
}

export async function authenticateRequest(
  req: VercelRequest,
): Promise<AuthenticatedRequest> {
  const token = parseBearerToken(req.headers.authorization);
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = getServerEnvironment();
  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    throw new HttpError(
      401,
      "UNAUTHENTICATED",
      "La sesión no es válida o ha expirado.",
    );
  }
  return { user: data.user, supabase };
}
