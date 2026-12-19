import type { AuthenticatedRequest } from "../../auth/request-auth.js";
import { getUserAccess } from "../../auth/user-access.js";
import { HttpError } from "../../errors/http-error.js";

export async function getCurrentUser(auth: AuthenticatedRequest) {
  const [{ data: profile, error: profileError }, access] = await Promise.all([
    auth.supabase
      .from("profiles")
      .select("id, full_name")
      .eq("id", auth.user.id)
      .maybeSingle(),
    getUserAccess(auth),
  ]);

  if (profileError) {
    throw new HttpError(
      500,
      "PROFILE_LOOKUP_FAILED",
      "No se pudo consultar el perfil de usuario.",
    );
  }

  return {
    user: { id: auth.user.id, email: auth.user.email ?? null },
    profile: profile ? { id: profile.id, fullName: profile.full_name } : null,
    roles: access.roles,
    permissions: access.permissions,
  };
}
