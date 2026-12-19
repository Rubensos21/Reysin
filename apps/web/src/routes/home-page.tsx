import { DownloadWorkbook } from "./workbook-capture";
import {
  Boxes,
  CircleAlert,
  ClipboardList,
  FileSpreadsheet,
  LogOut,
  PackageSearch,
  Truck,
  UsersRound,
  ShieldCheck,
} from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fetchCurrentIdentity } from "@/lib/api";
import { sheets } from "@/lib/workbook-sheets";
import { supabase } from "@/lib/supabase";

const pageTitles: Record<string, string> = {
  "/": "Inicio",
  "/catalog/products": "Catálogo de productos",
  "/catalog/import": "Importar catálogo",
  "/inventory": "Inventario",
  "/purchases": "Proveedores y compras",
  "/admin/users": "Usuarios y permisos",
};

export function HomePage() {
  const identity = useQuery({
    queryKey: ["identity"],
    queryFn: fetchCurrentIdentity,
    retry: false,
  });
  const location = useLocation();
  const person =
    identity.data?.profile?.fullName || identity.data?.user.email || "Usuario";
  const permissions = identity.data?.permissions ?? [];

  async function signOut() {
    await supabase?.auth.signOut();
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark brand-mark-small">
            <Boxes size={19} />
          </div>
          <div className="brand-copy">
            <span>REYSIN</span>
            <small>OPERACIONES</small>
          </div>
        </div>
        <div className="sidebar-label">ESPACIO DE TRABAJO</div>
        <nav className="sidebar-nav" aria-label="Navegación principal">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `nav-item${isActive ? " nav-item-active" : ""}`
            }
          >
            <ClipboardList size={16} />
            Inicio
          </NavLink>
          {permissions.includes("workbook.read") &&
            sheets.map((name) => (
              <NavLink
                className={({ isActive }) =>
                  isActive ? "nav-item nav-item-active" : "nav-item"
                }
                key={name}
                to={"/hojas/" + encodeURIComponent(name)}
              >
                <FileSpreadsheet size={16} />
                {name}
              </NavLink>
            ))}
          {permissions.includes("catalog.read") && (
            <NavLink
              to="/catalog/products"
              className={({ isActive }) =>
                `nav-item${isActive ? " nav-item-active" : ""}`
              }
            >
              <PackageSearch size={16} />
              Catálogo
            </NavLink>
          )}
          {permissions.includes("catalog.manage") && (
            <NavLink
              to="/catalog/import"
              className={({ isActive }) =>
                `nav-item${isActive ? " nav-item-active" : ""}`
              }
            >
              <FileSpreadsheet size={16} />
              Importar catálogo
            </NavLink>
          )}
          {permissions.includes("inventory.read") && (
            <NavLink
              to="/inventory"
              className={({ isActive }) =>
                `nav-item${isActive ? " nav-item-active" : ""}`
              }
            >
              <Boxes size={16} />
              Inventario
            </NavLink>
          )}
          {permissions.includes("purchases.read") && (
            <NavLink
              to="/purchases"
              className={({ isActive }) =>
                `nav-item${isActive ? " nav-item-active" : ""}`
              }
            >
              <Truck size={16} />
              Compras
            </NavLink>
          )}
          {permissions.includes("users.manage") && (
            <NavLink
              to="/admin/users"
              className={({ isActive }) =>
                `nav-item${isActive ? " nav-item-active" : ""}`
              }
            >
              <UsersRound size={16} />
              Usuarios
            </NavLink>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="environment-pill">
            <span />
            Conectado a Supabase
          </div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            Reysin <span>/</span> {pageTitles[location.pathname] ?? "Módulo"}
          </div>
          <div className="user-menu">
            <div className="avatar">{person.slice(0, 1).toUpperCase()}</div>
            <div className="user-meta">
              <strong>{person}</strong>
              <small>
                {identity.data?.roles.map((role) => role.name).join(", ") ||
                  "Sin rol asignado"}
              </small>
            </div>
            <button
              className="icon-button"
              type="button"
              onClick={signOut}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <Outlet />
      </main>
    </div>
  );
}

export function DashboardPage() {
  const identity = useQuery({
    queryKey: ["identity"],
    queryFn: fetchCurrentIdentity,
    retry: false,
  });
  const permissions = identity.data?.permissions ?? [];

  return (
    <div className="page-content">
      <span className="eyebrow">INICIO</span>
      <h1>Operación Reysin</h1>
      <p className="page-lede">
        Consulta y administra los datos del sistema según los permisos asignados
        a tu cuenta.
      </p>
      {identity.isPending && (
        <div className="notice">
          <span className="loader-dot" />
          Verificando identidad y permisos…
        </div>
      )}
      {identity.isError && (
        <div className="notice notice-error">
          <CircleAlert size={18} />
          <span>{identity.error.message}</span>
        </div>
      )}
      {identity.data && identity.data.roles.length === 0 && (
        <div className="notice notice-warning">
          <ShieldCheck size={19} />
          <div>
            <strong>Acceso pendiente de asignación</strong>
            <span>
              Tu cuenta inició sesión, pero aún no tiene roles ni permisos
              asignados. Consulta al responsable del sistema.
            </span>
          </div>
        </div>
      )}
      {identity.data && identity.data.roles.length > 0 && (
        <div className="setup-card">
          <div className="setup-icon">
            <ShieldCheck size={21} />
          </div>
          <div>
            <strong>Sesión y permisos verificados</strong>
            <p>
              Las operaciones disponibles se basan en los permisos almacenados
              en Supabase.
            </p>
          </div>
          <span className="status-badge">CONECTADO</span>
        </div>
      )}
      {permissions.includes("workbook.read") && (
        <section>
          <div className="book-toolbar">
            <h2>Hojas de Reyquin</h2>
            <DownloadWorkbook />
          </div>
          <nav aria-label="Hojas de Reyquin" className="workbook-links">
            {sheets.map((name) => (
              <NavLink key={name} to={"/hojas/" + encodeURIComponent(name)}>
                {name}
              </NavLink>
            ))}
          </nav>
        </section>
      )}
      <div className="section-heading">
        <h2>Módulos disponibles</h2>
        <span>ACCESO SEGÚN PERMISOS</span>
      </div>
      <div className="status-grid">
        {permissions.includes("catalog.read") && (
          <NavLink
            className="status-card status-card-link"
            to="/catalog/products"
          >
            <span className="status-index">CATÁLOGO</span>
            <PackageSearch size={20} />
            <h3>Productos</h3>
            <p>
              Categorías, marcas, unidades y seguimiento por cantidad, serie o
              lote.
            </p>
            <span className="status-tag">ABRIR</span>
          </NavLink>
        )}
        {permissions.includes("inventory.read") && (
          <NavLink className="status-card status-card-link" to="/inventory">
            <span className="status-index">ALMACENES</span>
            <Boxes size={20} />
            <h3>Inventario</h3>
            <p>
              Existencias por almacén y ubicación, entradas y movimientos
              auditados.
            </p>
            <span className="status-tag">ABRIR</span>
          </NavLink>
        )}
        {permissions.includes("purchases.read") && (
          <NavLink className="status-card status-card-link" to="/purchases">
            <span className="status-index">ABASTECIMIENTO</span>
            <Truck size={20} />
            <h3>Proveedores y compras</h3>
            <p>
              Órdenes con recepción parcial e inventario actualizado de forma
              atómica.
            </p>
            <span className="status-tag">ABRIR</span>
          </NavLink>
        )}
        {permissions.includes("users.manage") && (
          <NavLink className="status-card status-card-link" to="/admin/users">
            <span className="status-index">SEGURIDAD</span>
            <UsersRound size={20} />
            <h3>Usuarios y permisos</h3>
            <p>
              Invitaciones privadas, asignación de roles y auditoría de accesos.
            </p>
            <span className="status-tag">ABRIR</span>
          </NavLink>
        )}
        {permissions.length === 0 && identity.data && (
          <div className="empty-state">
            No hay módulos habilitados para esta cuenta.
          </div>
        )}
      </div>
      <footer className="page-footer">
        <span>Reysin · Inventario y operaciones</span>
        <span>Catálogo e inventario base</span>
      </footer>
    </div>
  );
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: string;
  children: React.ReactNode;
}) {
  const identity = useQuery({
    queryKey: ["identity"],
    queryFn: fetchCurrentIdentity,
    retry: false,
  });
  if (identity.isPending)
    return (
      <div className="page-content">
        <div className="notice">Validando permisos…</div>
      </div>
    );
  if (identity.isError)
    return (
      <div className="page-content">
        <div className="notice notice-error" role="alert">
          {identity.error.message}
        </div>
      </div>
    );
  if (!identity.data.permissions.includes(permission))
    return (
      <div className="page-content">
        <div className="notice notice-warning">
          <ShieldCheck size={19} />
          <div>
            <strong>Acceso denegado</strong>
            <span>No tienes el permiso necesario para abrir este módulo.</span>
          </div>
        </div>
      </div>
    );
  return children;
}
