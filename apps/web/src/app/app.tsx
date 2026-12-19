import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./use-auth";
import { DashboardPage, HomePage, RequirePermission } from "@/routes/home-page";
import { WorkbookPage } from "@/routes/workbook-page";
import { LoginPage } from "@/routes/login-page";
import { supabase } from "@/lib/supabase";

const CatalogPage = lazy(() =>
  import("@/routes/catalog-page").then((module) => ({
    default: module.CatalogPage,
  })),
);
const CatalogImportPage = lazy(() =>
  import("@/routes/catalog-import-page").then((module) => ({
    default: module.CatalogImportPage,
  })),
);
const InventoryPage = lazy(() =>
  import("@/routes/inventory-page").then((module) => ({
    default: module.InventoryPage,
  })),
);
const PurchasesPage = lazy(() =>
  import("@/routes/purchases-page").then((module) => ({
    default: module.PurchasesPage,
  })),
);
const UsersPage = lazy(() =>
  import("@/routes/users-page").then((module) => ({
    default: module.UsersPage,
  })),
);

export function App() {
  const { session, loading } = useAuth();
  if (!supabase) return <LoginPage />;
  if (loading)
    return (
      <main className="loading-screen">
        <div className="brand-mark">
          <span className="loader-dot" />
        </div>
        <p>Verificando sesión…</p>
      </main>
    );
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={session ? <HomePage /> : <Navigate to="/login" replace />}
        >
          <Route index element={<DashboardPage />} />
          <Route
            path="hojas/:name"
            element={
              <RequirePermission permission="workbook.read">
                <WorkbookPage />
              </RequirePermission>
            }
          />
          <Route
            path="catalog/products"
            element={
              <RequirePermission permission="catalog.read">
                <Suspense
                  fallback={
                    <div className="page-content">
                      <div className="notice">Cargando catálogo…</div>
                    </div>
                  }
                >
                  <CatalogPage />
                </Suspense>
              </RequirePermission>
            }
          />
          <Route
            path="catalog/import"
            element={
              <RequirePermission permission="catalog.manage">
                <Suspense
                  fallback={
                    <div className="page-content">
                      <div className="notice">Cargando importación…</div>
                    </div>
                  }
                >
                  <CatalogImportPage />
                </Suspense>
              </RequirePermission>
            }
          />
          <Route
            path="inventory"
            element={
              <RequirePermission permission="inventory.read">
                <Suspense
                  fallback={
                    <div className="page-content">
                      <div className="notice">Cargando inventario…</div>
                    </div>
                  }
                >
                  <InventoryPage />
                </Suspense>
              </RequirePermission>
            }
          />
          <Route
            path="purchases"
            element={
              <RequirePermission permission="purchases.read">
                <Suspense
                  fallback={
                    <div className="page-content">
                      <div className="notice">Cargando compras…</div>
                    </div>
                  }
                >
                  <PurchasesPage />
                </Suspense>
              </RequirePermission>
            }
          />
          <Route
            path="admin/users"
            element={
              <RequirePermission permission="users.manage">
                <Suspense
                  fallback={
                    <div className="page-content">
                      <div className="notice">Cargando administración…</div>
                    </div>
                  }
                >
                  <UsersPage />
                </Suspense>
              </RequirePermission>
            }
          />
        </Route>
        <Route
          path="/login"
          element={session ? <Navigate to="/" replace /> : <LoginPage />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
