import type { AuthenticatedRequest } from "../../auth/request-auth.js";
import { requirePermission } from "../../auth/user-access.js";
import { throwDatabaseError } from "../../database/throw-database-error.js";
import { HttpError } from "../../errors/http-error.js";
import type {
  PurchaseInput,
  PurchaseReceiptInput,
  SupplierInput,
} from "./schemas.js";

export async function listSuppliers(
  auth: AuthenticatedRequest,
  input: { search?: string; limit: number; offset: number },
) {
  await requirePermission(auth, "suppliers.read");
  let query = auth.supabase
    .from("suppliers")
    .select("id, code, name, tax_id, contact_name, email, phone, is_active", {
      count: "exact",
    })
    .order("name", { ascending: true })
    .range(input.offset, input.offset + input.limit - 1);
  if (input.search) {
    const term = input.search.replaceAll("%", "\\%").replaceAll("_", "\\_");
    query = query.ilike("name", `%${term}%`);
  }
  const { data, error, count } = await query;
  if (error) throwDatabaseError(error);
  return {
    items: data ?? [],
    total: count ?? 0,
    limit: input.limit,
    offset: input.offset,
  };
}

export async function createSupplier(
  auth: AuthenticatedRequest,
  input: SupplierInput,
) {
  await requirePermission(auth, "suppliers.manage");
  const { data, error } = await auth.supabase
    .from("suppliers")
    .insert({
      code: input.code,
      name: input.name,
      tax_id: input.taxId ?? null,
      contact_name: input.contactName ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      notes: input.notes ?? null,
    })
    .select("id, code, name, tax_id, contact_name, email, phone, is_active")
    .single();
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(
      500,
      "DATABASE_ERROR",
      "No se pudo crear el proveedor.",
    );
  return data;
}

export async function listPurchases(
  auth: AuthenticatedRequest,
  input: {
    warehouseId?: string;
    status?: "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
    limit: number;
    offset: number;
  },
) {
  await requirePermission(auth, "purchases.read");
  let query = auth.supabase
    .from("purchases")
    .select(
      "id, purchase_number, status, supplier_reference, notes, created_at, supplier:suppliers(id, code, name), warehouse:warehouses(id, code, name), items:purchase_items(id, product_id, ordered_quantity:ordered_quantity::text, received_quantity:received_quantity::text, unit_cost:unit_cost::text, product:products(sku, name, tracking_mode, unit:units(code, decimal_places)))",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(input.offset, input.offset + input.limit - 1);
  if (input.warehouseId) query = query.eq("warehouse_id", input.warehouseId);
  if (input.status) query = query.eq("status", input.status);
  const { data, error, count } = await query;
  if (error) throwDatabaseError(error);
  return {
    items: data ?? [],
    total: count ?? 0,
    limit: input.limit,
    offset: input.offset,
  };
}

export async function getPurchase(auth: AuthenticatedRequest, id: string) {
  await requirePermission(auth, "purchases.read");
  const { data, error } = await auth.supabase
    .from("purchases")
    .select(
      "id, purchase_number, status, supplier_reference, notes, created_at, supplier:suppliers(id, code, name), warehouse:warehouses(id, code, name), items:purchase_items(id, product_id, ordered_quantity:ordered_quantity::text, received_quantity:received_quantity::text, unit_cost:unit_cost::text, product:products(sku, name, tracking_mode, unit:units(code, decimal_places))), receipts:purchase_receipts(id, purchase_item_id, quantity:quantity::text, received_at, movement_id, lot:product_lots(lot_code), serial:product_serials(serial_number))",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throwDatabaseError(error);
  if (!data) throw new HttpError(404, "NOT_FOUND", "No se encontró la compra.");
  return data;
}

export async function createPurchase(
  auth: AuthenticatedRequest,
  idempotencyKey: string,
  input: PurchaseInput,
) {
  await requirePermission(auth, "purchases.manage");
  const { data, error } = await auth.supabase.rpc("create_purchase", {
    p_idempotency_key: idempotencyKey,
    p_purchase_number: input.purchaseNumber,
    p_supplier_id: input.supplierId,
    p_warehouse_id: input.warehouseId,
    p_supplier_reference: input.supplierReference ?? null,
    p_notes: input.notes ?? null,
    p_items: input.items,
  });
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(
      500,
      "DATABASE_ERROR",
      "No se pudo registrar la compra.",
    );
  return data;
}

export async function receivePurchaseItem(
  auth: AuthenticatedRequest,
  idempotencyKey: string,
  purchaseId: string,
  input: PurchaseReceiptInput,
) {
  await requirePermission(auth, "purchases.receive");
  const { data, error } = await auth.supabase.rpc("receive_purchase_item", {
    p_idempotency_key: idempotencyKey,
    p_purchase_id: purchaseId,
    p_purchase_item_id: input.itemId,
    p_storage_location_id: input.storageLocationId,
    p_quantity: input.quantity,
    p_reason: input.reason,
    p_lot_code: input.lotCode?.toUpperCase() ?? null,
    p_serial_number: input.serialNumber?.toUpperCase() ?? null,
  });
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(500, "DATABASE_ERROR", "No se pudo recibir la compra.");
  return data;
}
