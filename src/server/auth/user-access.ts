import { z } from "zod";
import type { AuthenticatedRequest } from "./request-auth.js";
import { HttpError } from "../errors/http-error.js";

const assignmentsSchema = z.array(
  z.object({
    role: z
      .object({
        id: z.string().uuid(),
        code: z.string(),
        name: z.string(),
        role_permissions: z.array(
          z.object({ permission: z.object({ code: z.string() }) }).nullable(),
        ),
      })
      .nullable(),
  }),
);

export async function getUserAccess(auth: AuthenticatedRequest) {
  const { data, error } = await auth.supabase
    .from("user_roles")
    .select(
      "role:roles(id, code, name, role_permissions(permission:permissions(code)))",
    )
    .eq("user_id", auth.user.id);

  if (error) {
    throw new HttpError(
      500,
      "ACCESS_LOOKUP_FAILED",
      "No se pudieron consultar tus permisos.",
    );
  }

  const parsedAssignments = assignmentsSchema.safeParse(data ?? []);
  if (!parsedAssignments.success) {
    throw new HttpError(
      500,
      "ACCESS_LOOKUP_FAILED",
      "No se pudieron consultar tus permisos.",
    );
  }

  const roles = parsedAssignments.data.flatMap(({ role }) =>
    role ? [{ id: role.id, code: role.code, name: role.name }] : [],
  );
  const permissions = [
    ...new Set(
      parsedAssignments.data.flatMap(
        ({ role }) =>
          role?.role_permissions.flatMap((entry) =>
            entry ? [entry.permission.code] : [],
          ) ?? [],
      ),
    ),
  ].sort();

  return { roles, permissions };
}

export function assertPermission(
  permissions: readonly string[],
  requiredPermission: string,
): void {
  if (!permissions.includes(requiredPermission)) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "No tienes permiso para realizar esta acción.",
    );
  }
}

export async function requirePermission(
  auth: AuthenticatedRequest,
  requiredPermission: string,
): Promise<void> {
  const access = await getUserAccess(auth);
  assertPermission(access.permissions, requiredPermission);
}
