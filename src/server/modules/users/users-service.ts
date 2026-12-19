import { createClient } from "@supabase/supabase-js";
import type { AuthenticatedRequest } from "../../auth/request-auth.js";
import {
  assertPermission,
  getUserAccess,
  requirePermission,
} from "../../auth/user-access.js";
import { getServerEnvironment } from "../../config/environment.js";
import { throwDatabaseError } from "../../database/throw-database-error.js";
import { HttpError } from "../../errors/http-error.js";
import type { z } from "zod";
import type { inviteUserSchema, userListQuerySchema } from "./schemas.js";

type InviteUserInput = z.infer<typeof inviteUserSchema>;
type UserListQuery = z.infer<typeof userListQuerySchema>;

function getAdminClient() {
  const environment = getServerEnvironment();
  if (!environment.SUPABASE_SECRET_KEY) {
    throw new HttpError(
      503,
      "SERVICE_NOT_CONFIGURED",
      "La administración de usuarios no está configurada.",
    );
  }
  return createClient(
    environment.SUPABASE_URL,
    environment.SUPABASE_SECRET_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    },
  );
}

export async function listAdminUsers(
  auth: AuthenticatedRequest,
  input: UserListQuery,
) {
  await requirePermission(auth, "users.manage");
  const admin = getAdminClient();
  const [
    { data: userPage, error: usersError },
    { data: roles, error: rolesError },
    { data: assignments, error: assignmentsError },
    { data: warehouseAssignments, error: warehouseAssignmentsError },
  ] = await Promise.all([
    admin.auth.admin.listUsers({ page: input.page, perPage: input.perPage }),
    admin.from("roles").select("id, code, name").order("name"),
    admin.from("user_roles").select("user_id, role_id"),
    admin.from("user_warehouse_access").select("user_id, warehouse_id"),
  ]);
  if (
    usersError ||
    rolesError ||
    assignmentsError ||
    warehouseAssignmentsError
  ) {
    throw new HttpError(
      500,
      "USER_LOOKUP_FAILED",
      "No se pudieron consultar los usuarios.",
    );
  }
  const roleById = new Map((roles ?? []).map((role) => [role.id, role]));
  const rolesByUser = new Map<string, { code: string; name: string }[]>();
  const warehousesByUser = new Map<string, string[]>();
  for (const assignment of assignments ?? []) {
    const role = roleById.get(assignment.role_id);
    if (!role) continue;
    const entries = rolesByUser.get(assignment.user_id) ?? [];
    entries.push({ code: role.code, name: role.name });
    rolesByUser.set(assignment.user_id, entries);
  }
  for (const assignment of warehouseAssignments ?? []) {
    const entries = warehousesByUser.get(assignment.user_id) ?? [];
    entries.push(assignment.warehouse_id);
    warehousesByUser.set(assignment.user_id, entries);
  }
  return {
    items: userPage.users.map((user) => ({
      id: user.id,
      email: user.email ?? null,
      createdAt: user.created_at,
      lastSignInAt: user.last_sign_in_at ?? null,
      confirmed: Boolean(user.email_confirmed_at),
      roles: rolesByUser.get(user.id) ?? [],
      warehouseIds: warehousesByUser.get(user.id) ?? [],
    })),
    roles: roles ?? [],
    page: input.page,
    perPage: input.perPage,
  };
}

export async function changeUserWarehouseAccess(
  auth: AuthenticatedRequest,
  userId: string,
  warehouseId: string,
  action: "grant" | "revoke",
) {
  await requirePermission(auth, "warehouse.manage");
  const rpc =
    action === "grant"
      ? "grant_user_warehouse_access"
      : "revoke_user_warehouse_access";
  const { data, error } = await auth.supabase.rpc(rpc, {
    p_user_id: userId,
    p_warehouse_id: warehouseId,
  });
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(
      500,
      "DATABASE_ERROR",
      "No se pudo actualizar el acceso al almacén.",
    );
  return data;
}

export async function inviteUser(
  auth: AuthenticatedRequest,
  input: InviteUserInput,
) {
  await requirePermission(auth, "users.manage");
  const access = await getUserAccess(auth);
  if (input.roleCode === "system_admin")
    assertPermission(access.permissions, "users.administer");
  const admin = getAdminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(input.email);
  if (error || !data.user) {
    throw new HttpError(
      409,
      "INVITATION_FAILED",
      "No se pudo invitar esa cuenta. Verifica si ya está registrada.",
    );
  }
  const { error: auditError } = await auth.supabase.rpc(
    "record_user_invitation",
    { p_user_id: data.user.id },
  );
  const { data: assignment, error: assignmentError } = await auth.supabase.rpc(
    "assign_user_role",
    {
      p_user_id: data.user.id,
      p_role_code: input.roleCode,
    },
  );
  if (assignmentError) {
    return {
      user: { id: data.user.id, email: data.user.email ?? input.email },
      roleCode: input.roleCode,
      roleAssigned: false,
      auditLogged: !auditError,
      message:
        "La invitación se envió, pero no se asignó el rol. Corrígelo desde Administración.",
    };
  }
  return {
    user: { id: data.user.id, email: data.user.email ?? input.email },
    roleCode: input.roleCode,
    auditLogged: !auditError,
    roleAssigned: Boolean(
      assignment &&
      typeof assignment === "object" &&
      "assigned" in assignment &&
      assignment.assigned,
    ),
  };
}

export async function changeUserRole(
  auth: AuthenticatedRequest,
  userId: string,
  roleCode: string,
  action: "assign" | "revoke",
) {
  await requirePermission(auth, "users.manage");
  const access = await getUserAccess(auth);
  if (roleCode === "system_admin")
    assertPermission(access.permissions, "users.administer");
  const rpc = action === "assign" ? "assign_user_role" : "revoke_user_role";
  const { data, error } = await auth.supabase.rpc(rpc, {
    p_user_id: userId,
    p_role_code: roleCode,
  });
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(500, "DATABASE_ERROR", "No se pudo actualizar el rol.");
  return data;
}
