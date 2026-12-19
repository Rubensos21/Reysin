import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ShieldCheck, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest, fetchCurrentIdentity } from "@/lib/api";

interface Role {
  id: string;
  code: string;
  name: string;
}

interface AdminUser {
  id: string;
  email: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  confirmed: boolean;
  roles: { code: string; name: string }[];
  warehouseIds: string[];
}

interface Warehouse {
  id: string;
  code: string;
  name: string;
}

interface AdminUsersResponse {
  items: AdminUser[];
  roles: Role[];
  page: number;
  perPage: number;
}

export function UsersPage() {
  const queryClient = useQueryClient();
  const identity = useQuery({
    queryKey: ["identity"],
    queryFn: fetchCurrentIdentity,
    retry: false,
  });
  const canAdminister =
    identity.data?.permissions.includes("users.administer") ?? false;
  const canManageWarehouses =
    identity.data?.permissions.includes("warehouse.manage") ?? false;
  const [email, setEmail] = useState("");
  const [roleCode, setRoleCode] = useState("inventory_operator");
  const [pendingRoles, setPendingRoles] = useState<Record<string, string>>({});
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => apiRequest<AdminUsersResponse>("admin/users?perPage=100"),
  });
  const warehouses = useQuery({
    queryKey: ["admin", "warehouses"],
    queryFn: () => apiRequest<{ items: Warehouse[] }>("warehouses"),
    enabled: canManageWarehouses,
  });
  const invite = useMutation({
    mutationFn: () =>
      apiRequest<{
        item: {
          user: { id: string; email: string };
          roleAssigned: boolean;
          auditLogged: boolean;
          message?: string;
        };
      }>("admin/users", {
        method: "POST",
        body: JSON.stringify({ email, roleCode }),
      }),
    onSuccess: async () => {
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
  const changeRole = useMutation({
    mutationFn: (input: {
      userId: string;
      roleCode: string;
      action: "assign" | "revoke";
    }) =>
      apiRequest(`admin/users/${input.userId}/roles`, {
        method: input.action === "assign" ? "POST" : "DELETE",
        body: JSON.stringify({ roleCode: input.roleCode }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
  const changeWarehouseAccess = useMutation({
    mutationFn: (input: {
      userId: string;
      warehouseId: string;
      action: "grant" | "revoke";
    }) =>
      apiRequest(`admin/users/${input.userId}/warehouses`, {
        method: input.action === "grant" ? "POST" : "DELETE",
        body: JSON.stringify({ warehouseId: input.warehouseId }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });

  function submitInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    invite.mutate();
  }

  function revoke(user: AdminUser, role: { code: string; name: string }) {
    if (
      !window.confirm(
        `¿Revocar el rol ${role.name} a ${user.email ?? user.id}?`,
      )
    )
      return;
    changeRole.mutate({
      userId: user.id,
      roleCode: role.code,
      action: "revoke",
    });
  }

  const availableRoles = (users.data?.roles ?? []).filter(
    (role) => role.code !== "system_admin" || canAdminister,
  );

  return (
    <div className="page-content">
      <span className="eyebrow">SEGURIDAD</span>
      <h1>Usuarios y permisos</h1>
      <p className="page-lede">
        Invita al personal desde Supabase Auth y administra los roles asignados.
        Las autorizaciones se validan de nuevo en la API y en PostgreSQL.
      </p>

      <div className="section-heading">
        <h2>Invitar usuario</h2>
        <span>SUPABASE AUTH</span>
      </div>
      <form className="product-form" onSubmit={submitInvite}>
        <label>
          Correo electrónico
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={254}
            required
          />
        </label>
        <label>
          Rol inicial
          <select
            value={roleCode}
            onChange={(event) => setRoleCode(event.target.value)}
            required
          >
            {availableRoles.map((role) => (
              <option key={role.id} value={role.code}>
                {role.name}
              </option>
            ))}
          </select>
        </label>
        <div className="form-actions form-wide">
          <Button
            type="submit"
            disabled={invite.isPending || availableRoles.length === 0}
          >
            <UserRoundPlus size={16} />
            {invite.isPending
              ? "Enviando invitación…"
              : "Invitar y asignar rol"}
          </Button>
        </div>
        {invite.isError && (
          <p className="form-error form-wide" role="alert">
            {invite.error.message}
          </p>
        )}
        {invite.data?.item.roleAssigned === false && (
          <div className="notice notice-warning form-wide" role="status">
            {invite.data.item.message ??
              "La invitación se envió, pero el rol requiere asignación manual."}
          </div>
        )}
        {invite.isSuccess && invite.data.item.roleAssigned && (
          <div className="notice form-wide" role="status">
            Invitación enviada a {invite.data.item.user.email}.
          </div>
        )}
        {invite.data?.item.roleAssigned && !invite.data.item.auditLogged && (
          <div className="notice notice-warning form-wide" role="status">
            La cuenta recibió un rol, pero el evento de invitación no pudo
            guardarse en auditoría. Revisa el registro antes de continuar.
          </div>
        )}
      </form>

      <div className="section-heading">
        <h2>Cuentas del sistema</h2>
        <span>{users.data ? `${users.data.items.length} CUENTAS` : ""}</span>
      </div>
      {users.isPending && <div className="notice">Consultando usuarios…</div>}
      {users.isError && (
        <div className="notice notice-error" role="alert">
          {users.error.message}
        </div>
      )}
      {users.data?.items.length === 0 && (
        <div className="empty-state">No hay cuentas para mostrar.</div>
      )}
      {!!users.data?.items.length && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Estado</th>
                <th>Roles asignados</th>
                <th>Administrar rol</th>
              </tr>
            </thead>
            <tbody>
              {users.data.items.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.email ?? "Sin correo"}</strong>
                    <small>{user.id}</small>
                  </td>
                  <td>
                    <span
                      className={
                        user.confirmed
                          ? "status-pill"
                          : "status-pill status-inactive"
                      }
                    >
                      {user.confirmed ? "Confirmada" : "Invitación pendiente"}
                    </span>
                  </td>
                  <td>
                    {user.roles.length ? (
                      user.roles.map((role) => (
                        <span className="role-chip" key={role.code}>
                          {role.name}
                          <button
                            type="button"
                            aria-label={`Revocar ${role.name}`}
                            onClick={() => revoke(user, role)}
                          >
                            ×
                          </button>
                        </span>
                      ))
                    ) : (
                      <span className="notice-inline">Sin rol asignado</span>
                    )}
                  </td>
                  <td>
                    <div className="role-actions">
                      <select
                        aria-label={`Rol para ${user.email ?? user.id}`}
                        value={pendingRoles[user.id] ?? ""}
                        onChange={(event) =>
                          setPendingRoles({
                            ...pendingRoles,
                            [user.id]: event.target.value,
                          })
                        }
                      >
                        <option value="">Selecciona rol</option>
                        {availableRoles
                          .filter(
                            (role) =>
                              !user.roles.some(
                                (assigned) => assigned.code === role.code,
                              ),
                          )
                          .map((role) => (
                            <option key={role.id} value={role.code}>
                              {role.name}
                            </option>
                          ))}
                      </select>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={
                          !pendingRoles[user.id] || changeRole.isPending
                        }
                        onClick={() =>
                          changeRole.mutate({
                            userId: user.id,
                            roleCode: pendingRoles[user.id],
                            action: "assign",
                          })
                        }
                      >
                        <Plus size={14} />
                        Asignar
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canManageWarehouses && users.data?.items.length ? (
        <>
          <div className="section-heading">
            <h2>Acceso por almacén</h2>
            <span>ASIGNACIÓN EXPLÍCITA</span>
          </div>
          {warehouses.isError && (
            <div className="notice notice-error" role="alert">
              {warehouses.error.message}
            </div>
          )}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Almacenes asignados</th>
                  <th>Administrar acceso</th>
                </tr>
              </thead>
              <tbody>
                {users.data.items.map((user) => {
                  const selectKey = `${user.id}:warehouse`;
                  return (
                    <tr key={user.id}>
                      <td>{user.email ?? user.id}</td>
                      <td>
                        {user.warehouseIds.length ? (
                          user.warehouseIds.map((warehouseId) => {
                            const warehouse = warehouses.data?.items.find(
                              (item) => item.id === warehouseId,
                            );
                            return (
                              <span className="role-chip" key={warehouseId}>
                                {warehouse?.code ?? warehouseId.slice(0, 8)}
                                <button
                                  type="button"
                                  aria-label={`Revocar acceso a ${warehouse?.name ?? warehouseId}`}
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        `¿Revocar el acceso de ${user.email ?? user.id} a ${warehouse?.name ?? "este almacén"}?`,
                                      )
                                    ) {
                                      changeWarehouseAccess.mutate({
                                        userId: user.id,
                                        warehouseId,
                                        action: "revoke",
                                      });
                                    }
                                  }}
                                >
                                  ×
                                </button>
                              </span>
                            );
                          })
                        ) : (
                          <span className="notice-inline">
                            Sin acceso a almacenes
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="role-actions">
                          <select
                            aria-label={`Almacén para ${user.email ?? user.id}`}
                            value={pendingRoles[selectKey] ?? ""}
                            onChange={(event) =>
                              setPendingRoles({
                                ...pendingRoles,
                                [selectKey]: event.target.value,
                              })
                            }
                          >
                            <option value="">Selecciona almacén</option>
                            {warehouses.data?.items
                              .filter(
                                (warehouse) =>
                                  !user.warehouseIds.includes(warehouse.id),
                              )
                              .map((warehouse) => (
                                <option key={warehouse.id} value={warehouse.id}>
                                  {warehouse.code} · {warehouse.name}
                                </option>
                              ))}
                          </select>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={
                              !pendingRoles[selectKey] ||
                              changeWarehouseAccess.isPending
                            }
                            onClick={() =>
                              changeWarehouseAccess.mutate({
                                userId: user.id,
                                warehouseId: pendingRoles[selectKey],
                                action: "grant",
                              })
                            }
                          >
                            <Plus size={14} /> Asignar
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {changeWarehouseAccess.isError && (
            <div className="notice notice-error" role="alert">
              {changeWarehouseAccess.error.message}
            </div>
          )}
        </>
      ) : null}
      {changeRole.isError && (
        <div className="notice notice-error" role="alert">
          {changeRole.error.message}
        </div>
      )}
      <div className="notice notice-warning">
        <ShieldCheck size={18} />
        <span>
          La clave administrativa de Supabase se usa solo en esta operación del
          servidor después de validar `users.manage`. Nunca se envía al
          navegador.
        </span>
      </div>
      <footer className="page-footer">
        <span>Reysin · Administración</span>
        <span>Los cambios de rol quedan auditados</span>
      </footer>
    </div>
  );
}
