import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, Boxes, CircleAlert, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import { fetchCurrentIdentity } from "@/lib/api";

interface ReferenceItem {
  id: string;
  sku?: string;
  code?: string;
  name: string;
  tracking_mode?: "QUANTITY" | "SERIAL" | "LOT";
  is_active?: boolean;
}

interface Warehouse {
  id: string;
  code: string;
  name: string;
  storage_locations: { id: string; code: string; name: string }[];
}

interface Balance {
  id: string;
  quantity: string;
  updated_at: string;
  product: {
    sku: string;
    name: string;
    tracking_mode: string;
    unit: { code: string; name: string } | null;
  } | null;
  warehouse: { code: string; name: string } | null;
  storage_location: { code: string; name: string } | null;
  lot: { lot_code: string } | null;
  serial: { serial_number: string } | null;
}

interface LowStockItem {
  product_id: string;
  sku: string;
  product_name: string;
  minimum_stock: string;
  warehouse_id: string;
  warehouse_code: string;
  warehouse_name: string;
  available_quantity: string;
}

export function InventoryPage() {
  const queryClient = useQueryClient();
  const identity = useQuery({
    queryKey: ["identity"],
    queryFn: fetchCurrentIdentity,
    retry: false,
  });
  const canManageWarehouses =
    identity.data?.permissions.includes("warehouse.manage") ?? false;
  const canReceive =
    identity.data?.permissions.includes("inventory.receive") ?? false;
  const warehouses = useQuery({
    queryKey: ["inventory", "warehouses"],
    queryFn: () => apiRequest<{ items: Warehouse[] }>("warehouses"),
  });
  const products = useQuery({
    queryKey: ["catalog", "products", "inventory-picker"],
    queryFn: () =>
      apiRequest<{ items: ReferenceItem[] }>(
        "catalog/products?limit=100&activeOnly=true",
      ),
    enabled: canReceive,
  });
  const balances = useQuery({
    queryKey: ["inventory", "balances"],
    queryFn: () =>
      apiRequest<{ items: Balance[]; total: number }>(
        "inventory/balances?limit=100",
      ),
  });
  const lowStock = useQuery({
    queryKey: ["inventory", "low-stock"],
    queryFn: () =>
      apiRequest<{ items: LowStockItem[]; total: number }>(
        "inventory/low-stock?limit=100",
      ),
  });
  const [warehouseForm, setWarehouseForm] = useState({
    code: "",
    name: "",
    initialLocationCode: "",
    initialLocationName: "",
  });
  const [receiptForm, setReceiptForm] = useState({
    productId: "",
    warehouseId: "",
    storageLocationId: "",
    quantity: "1",
    reason: "",
    sourceDocument: "",
    lotCode: "",
    serialNumber: "",
  });

  const selectedProduct = products.data?.items.find(
    (product) => product.id === receiptForm.productId,
  );
  const selectedWarehouse = warehouses.data?.items.find(
    (warehouse) => warehouse.id === receiptForm.warehouseId,
  );
  const locations = selectedWarehouse?.storage_locations ?? [];

  const createWarehouse = useMutation({
    mutationFn: () =>
      apiRequest("warehouses", {
        method: "POST",
        body: JSON.stringify(warehouseForm),
      }),
    onSuccess: async () => {
      setWarehouseForm({
        code: "",
        name: "",
        initialLocationCode: "",
        initialLocationName: "",
      });
      await queryClient.invalidateQueries({
        queryKey: ["inventory", "warehouses"],
      });
    },
  });

  const receive = useMutation({
    mutationFn: () =>
      apiRequest("inventory/receipts", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({
          productId: receiptForm.productId,
          warehouseId: receiptForm.warehouseId,
          storageLocationId: receiptForm.storageLocationId,
          quantity:
            selectedProduct?.tracking_mode === "SERIAL"
              ? "1"
              : receiptForm.quantity,
          reason: receiptForm.reason,
          sourceDocument: receiptForm.sourceDocument,
          lotCode: receiptForm.lotCode || undefined,
          serialNumber: receiptForm.serialNumber || undefined,
        }),
      }),
    onSuccess: async () => {
      setReceiptForm((current) => ({
        ...current,
        quantity: "1",
        reason: "",
        sourceDocument: "",
        lotCode: "",
        serialNumber: "",
      }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["inventory", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory", "movements"] }),
      ]);
    },
  });

  const balanceItems = useMemo(
    () => balances.data?.items ?? [],
    [balances.data],
  );

  function submitWarehouse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createWarehouse.mutate();
  }

  function submitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    receive.mutate();
  }

  return (
    <div className="page-content">
      <span className="eyebrow">ALMACENES</span>
      <h1>Inventario</h1>
      <p className="page-lede">
        Consulta existencias por almacén y ubicación. Las entradas quedan
        registradas como movimientos inmutables.
      </p>

      <div className="section-heading">
        <h2>Alertas de stock mínimo</h2>
        <span>
          {lowStock.data ? `${lowStock.data.total} ALERTAS` : "POR ALMACÉN"}
        </span>
      </div>
      {lowStock.isPending && (
        <div className="notice">Consultando niveles mínimos…</div>
      )}
      {lowStock.isError && (
        <div className="notice notice-error" role="alert">
          {lowStock.error.message}
        </div>
      )}
      {lowStock.data?.items.length === 0 && (
        <div className="notice">
          <span>Sin alertas de stock mínimo en almacenes asignados.</span>
        </div>
      )}
      {!!lowStock.data?.items.length && (
        <div className="notice notice-warning">
          <CircleAlert size={19} />
          <div>
            <strong>{lowStock.data.total} productos debajo del mínimo</strong>
            <span>
              {lowStock.data.items
                .slice(0, 4)
                .map(
                  (item) =>
                    `${item.sku} · ${item.warehouse_name}: ${item.available_quantity}/${item.minimum_stock}`,
                )
                .join(" | ")}
              {lowStock.data.total > 4 ? " · …" : ""}
            </span>
          </div>
        </div>
      )}

      {canManageWarehouses && (
        <>
          <div className="section-heading">
            <h2>Crear almacén</h2>
            <span>SE ASIGNA A TU CUENTA</span>
          </div>
          <form className="product-form" onSubmit={submitWarehouse}>
            <label>
              Código
              <input
                value={warehouseForm.code}
                onChange={(event) =>
                  setWarehouseForm({
                    ...warehouseForm,
                    code: event.target.value,
                  })
                }
                maxLength={32}
                required
              />
            </label>
            <label>
              Nombre
              <input
                value={warehouseForm.name}
                onChange={(event) =>
                  setWarehouseForm({
                    ...warehouseForm,
                    name: event.target.value,
                  })
                }
                maxLength={120}
                required
              />
            </label>
            <label>
              Código de ubicación inicial
              <input
                value={warehouseForm.initialLocationCode}
                onChange={(event) =>
                  setWarehouseForm({
                    ...warehouseForm,
                    initialLocationCode: event.target.value,
                  })
                }
                maxLength={32}
                required
              />
            </label>
            <label>
              Nombre de ubicación inicial
              <input
                value={warehouseForm.initialLocationName}
                onChange={(event) =>
                  setWarehouseForm({
                    ...warehouseForm,
                    initialLocationName: event.target.value,
                  })
                }
                maxLength={120}
                required
              />
            </label>
            {createWarehouse.isError && (
              <p className="form-error form-wide" role="alert">
                {createWarehouse.error.message}
              </p>
            )}
            <div className="form-actions form-wide">
              <Button type="submit" disabled={createWarehouse.isPending}>
                <Plus size={15} />
                {createWarehouse.isPending
                  ? "Creando…"
                  : "Crear almacén y ubicación"}
              </Button>
            </div>
          </form>
        </>
      )}

      {canReceive && (
        <>
          <div className="section-heading">
            <h2>Registrar entrada</h2>
            <span>TRANSACCIÓN ATÓMICA · IDEMPOTENTE</span>
          </div>
          {(!warehouses.data?.items.length || !products.data?.items.length) && (
            <div className="notice notice-warning">
              Para recibir artículos necesitas un almacén asignado, productos y
              permisos de entrada.
            </div>
          )}
          <form className="product-form" onSubmit={submitReceipt}>
            <label>
              Producto
              <select
                value={receiptForm.productId}
                onChange={(event) =>
                  setReceiptForm({
                    ...receiptForm,
                    productId: event.target.value,
                  })
                }
                required
              >
                <option value="">Selecciona producto</option>
                {products.data?.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.sku} · {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Almacén
              <select
                value={receiptForm.warehouseId}
                onChange={(event) =>
                  setReceiptForm({
                    ...receiptForm,
                    warehouseId: event.target.value,
                    storageLocationId: "",
                  })
                }
                required
              >
                <option value="">Selecciona almacén</option>
                {warehouses.data?.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} · {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Ubicación
              <select
                value={receiptForm.storageLocationId}
                onChange={(event) =>
                  setReceiptForm({
                    ...receiptForm,
                    storageLocationId: event.target.value,
                  })
                }
                required
              >
                <option value="">Selecciona ubicación</option>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.code} · {location.name}
                  </option>
                ))}
              </select>
            </label>
            {selectedProduct?.tracking_mode === "LOT" && (
              <label>
                Lote
                <input
                  value={receiptForm.lotCode}
                  onChange={(event) =>
                    setReceiptForm({
                      ...receiptForm,
                      lotCode: event.target.value,
                    })
                  }
                  maxLength={120}
                  required
                />
              </label>
            )}
            {selectedProduct?.tracking_mode === "SERIAL" ? (
              <label>
                Número de serie
                <input
                  value={receiptForm.serialNumber}
                  onChange={(event) =>
                    setReceiptForm({
                      ...receiptForm,
                      serialNumber: event.target.value,
                    })
                  }
                  maxLength={120}
                  required
                />
              </label>
            ) : (
              <label>
                Cantidad
                <input
                  inputMode="decimal"
                  value={receiptForm.quantity}
                  onChange={(event) =>
                    setReceiptForm({
                      ...receiptForm,
                      quantity: event.target.value,
                    })
                  }
                  pattern="(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?"
                  required
                />
              </label>
            )}
            <label>
              Documento de origen
              <input
                value={receiptForm.sourceDocument}
                onChange={(event) =>
                  setReceiptForm({
                    ...receiptForm,
                    sourceDocument: event.target.value,
                  })
                }
                maxLength={120}
                required
              />
            </label>
            <label>
              Motivo
              <input
                value={receiptForm.reason}
                onChange={(event) =>
                  setReceiptForm({ ...receiptForm, reason: event.target.value })
                }
                maxLength={500}
                required
              />
            </label>
            {receive.isError && (
              <p className="form-error form-wide" role="alert">
                {receive.error.message}
              </p>
            )}
            <div className="form-actions form-wide">
              <Button
                type="submit"
                disabled={
                  receive.isPending ||
                  !products.data?.items.length ||
                  !warehouses.data?.items.length
                }
              >
                <ArrowDownToLine size={16} />
                {receive.isPending ? "Registrando…" : "Confirmar entrada"}
              </Button>
            </div>
          </form>
        </>
      )}

      <div className="section-heading">
        <h2>Existencias</h2>
        <span>
          {balances.data ? `${balances.data.total} REGISTROS` : "POR UBICACIÓN"}
        </span>
      </div>
      {balances.isPending && (
        <div className="notice">Consultando existencias…</div>
      )}
      {balances.isError && (
        <div className="notice notice-error" role="alert">
          {balances.error.message}
        </div>
      )}
      {balanceItems.length === 0 && balances.data && (
        <div className="empty-state">
          <Boxes size={22} />
          <strong>Sin existencias registradas</strong>
          <span>
            Las entradas confirmadas aparecerán aquí por producto, almacén y
            ubicación.
          </span>
        </div>
      )}
      {balanceItems.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Almacén</th>
                <th>Ubicación</th>
                <th>Lote / serie</th>
                <th>Existencia</th>
              </tr>
            </thead>
            <tbody>
              {balanceItems.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.product?.name ?? "Producto"}</strong>
                    <small>{item.product?.sku ?? ""}</small>
                  </td>
                  <td>{item.warehouse?.name ?? "—"}</td>
                  <td>{item.storage_location?.name ?? "—"}</td>
                  <td>
                    {item.lot?.lot_code ?? item.serial?.serial_number ?? "—"}
                  </td>
                  <td className="quantity-cell">
                    {item.quantity} {item.product?.unit?.code ?? "unid."}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {warehouses.isError && (
        <div className="notice notice-error" role="alert">
          {warehouses.error.message}
        </div>
      )}
      <footer className="page-footer">
        <span>Reysin · Inventario centralizado</span>
        <span>El saldo se deriva de entradas confirmadas</span>
      </footer>
    </div>
  );
}
