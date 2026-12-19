import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest, fetchCurrentIdentity } from "@/lib/api";

interface Collection<T> {
  items: T[];
  total?: number;
}

interface Supplier {
  id: string;
  code: string;
  name: string;
}

interface Product {
  id: string;
  sku: string;
  name: string;
  tracking_mode: "QUANTITY" | "SERIAL" | "LOT";
  unit: { code: string; decimal_places: number } | null;
}

interface Warehouse {
  id: string;
  code: string;
  name: string;
  storage_locations: { id: string; code: string; name: string }[];
}

interface PurchaseItem {
  id: string;
  product_id: string;
  ordered_quantity: string;
  received_quantity: string;
  unit_cost: string;
  product: Product | null;
}

interface Purchase {
  id: string;
  purchase_number: string;
  status: "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
  supplier: Supplier | null;
  warehouse: { id: string; code: string; name: string } | null;
  items: PurchaseItem[];
}

const emptySupplier = {
  code: "",
  name: "",
  taxId: "",
  contactName: "",
  email: "",
  phone: "",
};

const emptyPurchase = {
  purchaseNumber: "",
  supplierId: "",
  warehouseId: "",
  supplierReference: "",
  notes: "",
  items: [{ productId: "", quantity: "1", unitCost: "0.0000" }],
};

function decimalUnits(value: string): bigint {
  const [integer, fraction = ""] = value.split(".");
  return BigInt(integer) * 10_000n + BigInt(fraction.padEnd(4, "0"));
}

function formatDecimalUnits(value: bigint): string {
  const integer = value / 10_000n;
  const fraction = (value % 10_000n)
    .toString()
    .padStart(4, "0")
    .replace(/0+$/, "");
  return fraction ? `${integer}.${fraction}` : integer.toString();
}

export function PurchasesPage() {
  const queryClient = useQueryClient();
  const identity = useQuery({
    queryKey: ["identity"],
    queryFn: fetchCurrentIdentity,
    retry: false,
  });
  const permissions = identity.data?.permissions ?? [];
  const canManageSuppliers = permissions.includes("suppliers.manage");
  const canManagePurchases = permissions.includes("purchases.manage");
  const canReceivePurchases = permissions.includes("purchases.receive");
  const [supplierForm, setSupplierForm] = useState(emptySupplier);
  const [purchaseForm, setPurchaseForm] = useState(emptyPurchase);
  const [receiptForm, setReceiptForm] = useState({
    itemId: "",
    storageLocationId: "",
    quantity: "1",
    reason: "",
    lotCode: "",
    serialNumber: "",
  });
  const [createKey, setCreateKey] = useState(() => crypto.randomUUID());
  const [receiptKey, setReceiptKey] = useState(() => crypto.randomUUID());

  const suppliers = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => apiRequest<Collection<Supplier>>("suppliers?limit=100"),
  });
  const warehouses = useQuery({
    queryKey: ["inventory", "warehouses"],
    queryFn: () => apiRequest<Collection<Warehouse>>("warehouses"),
  });
  const products = useQuery({
    queryKey: ["catalog", "purchase-products"],
    queryFn: () =>
      apiRequest<Collection<Product>>(
        "catalog/products?activeOnly=true&limit=100",
      ),
    enabled: canManagePurchases,
  });
  const purchases = useQuery({
    queryKey: ["purchases"],
    queryFn: () => apiRequest<Collection<Purchase>>("purchases?limit=100"),
  });

  const createSupplier = useMutation({
    mutationFn: () =>
      apiRequest("suppliers", {
        method: "POST",
        body: JSON.stringify({
          ...supplierForm,
          taxId: supplierForm.taxId || null,
          contactName: supplierForm.contactName || null,
          email: supplierForm.email || null,
          phone: supplierForm.phone || null,
        }),
      }),
    onSuccess: async () => {
      setSupplierForm(emptySupplier);
      await queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
  });

  const createPurchase = useMutation({
    mutationFn: () =>
      apiRequest("purchases", {
        method: "POST",
        headers: { "Idempotency-Key": createKey },
        body: JSON.stringify({
          purchaseNumber: purchaseForm.purchaseNumber,
          supplierId: purchaseForm.supplierId,
          warehouseId: purchaseForm.warehouseId,
          supplierReference: purchaseForm.supplierReference || null,
          notes: purchaseForm.notes || null,
          items: purchaseForm.items,
        }),
      }),
    onSuccess: async () => {
      setPurchaseForm(emptyPurchase);
      setCreateKey(crypto.randomUUID());
      await queryClient.invalidateQueries({ queryKey: ["purchases"] });
    },
  });

  const receivePurchase = useMutation({
    mutationFn: () => {
      const selected = receiptTarget;
      if (!selected) throw new Error("Selecciona una partida pendiente.");
      return apiRequest(`purchases/${selected.purchase.id}/receipts`, {
        method: "POST",
        headers: { "Idempotency-Key": receiptKey },
        body: JSON.stringify({
          itemId: selected.item.id,
          storageLocationId: receiptForm.storageLocationId,
          quantity:
            selected.item.product?.tracking_mode === "SERIAL"
              ? "1"
              : receiptForm.quantity,
          reason: receiptForm.reason,
          lotCode: receiptForm.lotCode || undefined,
          serialNumber: receiptForm.serialNumber || undefined,
        }),
      });
    },
    onSuccess: async () => {
      setReceiptForm({
        itemId: "",
        storageLocationId: "",
        quantity: "1",
        reason: "",
        lotCode: "",
        serialNumber: "",
      });
      setReceiptKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory", "movements"] }),
      ]);
    },
  });

  const receiptTargets = useMemo(
    () =>
      (purchases.data?.items ?? []).flatMap((purchase) =>
        purchase.items
          .filter(
            (item) =>
              decimalUnits(item.ordered_quantity) >
              decimalUnits(item.received_quantity),
          )
          .map((item) => ({ purchase, item })),
      ),
    [purchases.data],
  );
  const receiptTarget = receiptTargets.find(
    (target) => target.item.id === receiptForm.itemId,
  );
  const receiptWarehouse = warehouses.data?.items.find(
    (warehouse) => warehouse.id === receiptTarget?.purchase.warehouse?.id,
  );
  const suppliersError = suppliers.error;

  function submitSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createSupplier.mutate();
  }

  function submitPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createPurchase.mutate();
  }

  function submitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    receivePurchase.mutate();
  }

  return (
    <div className="page-content">
      <span className="eyebrow">ABASTECIMIENTO</span>
      <h1>Proveedores y compras</h1>
      <p className="page-lede">
        Las órdenes no cambian existencias. El saldo aumenta al confirmar cada
        recepción parcial.
      </p>

      {canManageSuppliers && (
        <>
          <div className="section-heading">
            <h2>Registrar proveedor</h2>
            <span>DATOS COMERCIALES</span>
          </div>
          <form className="product-form" onSubmit={submitSupplier}>
            <label>
              Código
              <input
                value={supplierForm.code}
                onChange={(event) =>
                  setSupplierForm({ ...supplierForm, code: event.target.value })
                }
                maxLength={32}
                required
              />
            </label>
            <label>
              Nombre
              <input
                value={supplierForm.name}
                onChange={(event) =>
                  setSupplierForm({ ...supplierForm, name: event.target.value })
                }
                maxLength={180}
                required
              />
            </label>
            <label>
              RFC / identificador fiscal
              <input
                value={supplierForm.taxId}
                onChange={(event) =>
                  setSupplierForm({
                    ...supplierForm,
                    taxId: event.target.value,
                  })
                }
                maxLength={64}
              />
            </label>
            <label>
              Contacto
              <input
                value={supplierForm.contactName}
                onChange={(event) =>
                  setSupplierForm({
                    ...supplierForm,
                    contactName: event.target.value,
                  })
                }
                maxLength={120}
              />
            </label>
            <label>
              Correo
              <input
                type="email"
                value={supplierForm.email}
                onChange={(event) =>
                  setSupplierForm({
                    ...supplierForm,
                    email: event.target.value,
                  })
                }
                maxLength={254}
              />
            </label>
            <label>
              Teléfono
              <input
                value={supplierForm.phone}
                onChange={(event) =>
                  setSupplierForm({
                    ...supplierForm,
                    phone: event.target.value,
                  })
                }
                maxLength={40}
              />
            </label>
            {createSupplier.isError && (
              <p className="form-error form-wide" role="alert">
                {createSupplier.error.message}
              </p>
            )}
            <div className="form-actions form-wide">
              <Button type="submit" disabled={createSupplier.isPending}>
                <Plus size={15} />
                {createSupplier.isPending ? "Guardando…" : "Guardar proveedor"}
              </Button>
            </div>
          </form>
        </>
      )}

      {canManagePurchases && (
        <>
          <div className="section-heading">
            <h2>Crear orden de compra</h2>
            <span>NO MUEVE EXISTENCIAS</span>
          </div>
          {(!suppliers.data?.items.length ||
            !warehouses.data?.items.length ||
            !products.data?.items.length) && (
            <div className="notice notice-warning">
              Necesitas proveedores, productos y un almacén asignado antes de
              crear una orden.
            </div>
          )}
          <form className="product-form" onSubmit={submitPurchase}>
            <label>
              Número de compra
              <input
                value={purchaseForm.purchaseNumber}
                onChange={(event) =>
                  setPurchaseForm({
                    ...purchaseForm,
                    purchaseNumber: event.target.value,
                  })
                }
                maxLength={64}
                required
              />
            </label>
            <label>
              Proveedor
              <select
                value={purchaseForm.supplierId}
                onChange={(event) =>
                  setPurchaseForm({
                    ...purchaseForm,
                    supplierId: event.target.value,
                  })
                }
                required
              >
                <option value="">Selecciona proveedor</option>
                {suppliers.data?.items.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.code} · {supplier.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Almacén
              <select
                value={purchaseForm.warehouseId}
                onChange={(event) =>
                  setPurchaseForm({
                    ...purchaseForm,
                    warehouseId: event.target.value,
                  })
                }
                required
              >
                <option value="">Selecciona almacén</option>
                {warehouses.data?.items.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.code} · {warehouse.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Referencia del proveedor
              <input
                value={purchaseForm.supplierReference}
                onChange={(event) =>
                  setPurchaseForm({
                    ...purchaseForm,
                    supplierReference: event.target.value,
                  })
                }
                maxLength={120}
              />
            </label>
            {purchaseForm.items.map((item, index) => {
              const selected = products.data?.items.find(
                (product) => product.id === item.productId,
              );
              return (
                <div className="form-wide product-form" key={index}>
                  <label>
                    Producto
                    <select
                      value={item.productId}
                      onChange={(event) =>
                        setPurchaseForm({
                          ...purchaseForm,
                          items: purchaseForm.items.map((entry, i) =>
                            i === index
                              ? { ...entry, productId: event.target.value }
                              : entry,
                          ),
                        })
                      }
                      required
                    >
                      <option value="">Selecciona producto</option>
                      {products.data?.items.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.sku} · {product.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Cantidad ordenada
                    <input
                      inputMode="decimal"
                      value={item.quantity}
                      onChange={(event) =>
                        setPurchaseForm({
                          ...purchaseForm,
                          items: purchaseForm.items.map((entry, i) =>
                            i === index
                              ? { ...entry, quantity: event.target.value }
                              : entry,
                          ),
                        })
                      }
                      pattern="(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?"
                      required
                    />
                  </label>
                  <label>
                    Costo unitario de compra
                    <input
                      inputMode="decimal"
                      value={item.unitCost}
                      onChange={(event) =>
                        setPurchaseForm({
                          ...purchaseForm,
                          items: purchaseForm.items.map((entry, i) =>
                            i === index
                              ? { ...entry, unitCost: event.target.value }
                              : entry,
                          ),
                        })
                      }
                      pattern="(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?"
                      required
                    />
                  </label>
                  {selected?.tracking_mode === "SERIAL" && (
                    <p className="notice form-wide">
                      La cantidad serializada debe ser entera. Cada número de
                      serie se recibe individualmente.
                    </p>
                  )}
                  {purchaseForm.items.length > 1 && (
                    <button
                      className="text-button"
                      type="button"
                      onClick={() =>
                        setPurchaseForm({
                          ...purchaseForm,
                          items: purchaseForm.items.filter(
                            (_, i) => i !== index,
                          ),
                        })
                      }
                    >
                      Quitar partida
                    </button>
                  )}
                </div>
              );
            })}
            <div className="form-actions form-wide">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setPurchaseForm({
                    ...purchaseForm,
                    items: [
                      ...purchaseForm.items,
                      { productId: "", quantity: "1", unitCost: "0.0000" },
                    ],
                  })
                }
              >
                <Plus size={15} /> Agregar partida
              </Button>
            </div>
            <label className="form-wide">
              Notas
              <input
                value={purchaseForm.notes}
                onChange={(event) =>
                  setPurchaseForm({
                    ...purchaseForm,
                    notes: event.target.value,
                  })
                }
                maxLength={1000}
              />
            </label>
            {createPurchase.isError && (
              <p className="form-error form-wide" role="alert">
                {createPurchase.error.message}
              </p>
            )}
            <div className="form-actions form-wide">
              <Button
                type="submit"
                disabled={
                  createPurchase.isPending ||
                  !suppliers.data?.items.length ||
                  !warehouses.data?.items.length ||
                  !products.data?.items.length
                }
              >
                <Plus size={15} />
                {createPurchase.isPending ? "Guardando…" : "Crear orden"}
              </Button>
            </div>
          </form>
        </>
      )}

      {canReceivePurchases && (
        <>
          <div className="section-heading">
            <h2>Recibir mercancía</h2>
            <span>PARCIAL · IDEMPOTENTE</span>
          </div>
          {receiptTargets.length === 0 && purchases.data && (
            <div className="notice">
              No hay partidas pendientes de recepción.
            </div>
          )}
          {receiptTargets.length > 0 && (
            <form className="product-form" onSubmit={submitReceipt}>
              <label>
                Orden y producto
                <select
                  value={receiptForm.itemId}
                  onChange={(event) =>
                    setReceiptForm({
                      ...receiptForm,
                      itemId: event.target.value,
                      storageLocationId: "",
                      lotCode: "",
                      serialNumber: "",
                    })
                  }
                  required
                >
                  <option value="">Selecciona partida pendiente</option>
                  {receiptTargets.map(({ purchase, item }) => (
                    <option key={item.id} value={item.id}>
                      {purchase.purchase_number} · {item.product?.sku} ·
                      pendientes{" "}
                      {formatDecimalUnits(
                        decimalUnits(item.ordered_quantity) -
                          decimalUnits(item.received_quantity),
                      )}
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
                  {receiptWarehouse?.storage_locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.code} · {location.name}
                    </option>
                  ))}
                </select>
              </label>
              {receiptTarget?.item.product?.tracking_mode === "LOT" && (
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
              {receiptTarget?.item.product?.tracking_mode === "SERIAL" ? (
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
                  Cantidad recibida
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
              <label className="form-wide">
                Motivo
                <input
                  value={receiptForm.reason}
                  onChange={(event) =>
                    setReceiptForm({
                      ...receiptForm,
                      reason: event.target.value,
                    })
                  }
                  maxLength={500}
                  required
                />
              </label>
              {receivePurchase.isError && (
                <p className="form-error form-wide" role="alert">
                  {receivePurchase.error.message}
                </p>
              )}
              <div className="form-actions form-wide">
                <Button type="submit" disabled={receivePurchase.isPending}>
                  <ArrowDownToLine size={15} />
                  {receivePurchase.isPending
                    ? "Recibiendo…"
                    : "Confirmar recepción"}
                </Button>
              </div>
            </form>
          )}
        </>
      )}

      {suppliersError && (
        <div className="notice notice-error" role="alert">
          {suppliersError.message}
        </div>
      )}
      {purchases.isPending && (
        <div className="notice">Consultando órdenes…</div>
      )}
      {purchases.isError && (
        <div className="notice notice-error" role="alert">
          {purchases.error.message}
        </div>
      )}
      {purchases.data?.items.length === 0 && (
        <div className="empty-state">Aún no hay órdenes de compra.</div>
      )}
      {!!purchases.data?.items.length && (
        <>
          <div className="section-heading">
            <h2>Órdenes de compra</h2>
            <span>{purchases.data.total} REGISTROS</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Orden</th>
                  <th>Proveedor</th>
                  <th>Almacén</th>
                  <th>Partidas</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {purchases.data.items.map((purchase) => (
                  <tr key={purchase.id}>
                    <td className="code-cell">{purchase.purchase_number}</td>
                    <td>{purchase.supplier?.name ?? "—"}</td>
                    <td>{purchase.warehouse?.name ?? "—"}</td>
                    <td>
                      {purchase.items.map((item) => (
                        <div key={item.id}>
                          <strong>{item.product?.sku}</strong> ·{" "}
                          {item.received_quantity}/{item.ordered_quantity} ·{" "}
                          {item.unit_cost} c/u
                        </div>
                      ))}
                    </td>
                    <td>
                      <span className="status-pill">
                        {purchase.status === "ORDERED"
                          ? "Pendiente"
                          : purchase.status === "PARTIALLY_RECEIVED"
                            ? "Parcial"
                            : purchase.status === "RECEIVED"
                              ? "Recibida"
                              : "Cancelada"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <footer className="page-footer">
        <span>Reysin · Compras</span>
        <span>Existencias solo cambian al recibir</span>
      </footer>
    </div>
  );
}
