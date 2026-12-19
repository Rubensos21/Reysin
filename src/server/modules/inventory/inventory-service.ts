import type { AuthenticatedRequest } from "../../auth/request-auth.js";
import {
  assertPermission,
  getUserAccess,
  requirePermission,
} from "../../auth/user-access.js";
import { throwDatabaseError } from "../../database/throw-database-error.js";
import { HttpError } from "../../errors/http-error.js";

export async function listWarehouses(auth: AuthenticatedRequest) {
  const access = await getUserAccess(auth);
  if (
    !access.permissions.includes("inventory.read") &&
    !access.permissions.includes("warehouse.manage")
  ) {
    assertPermission(access.permissions, "inventory.read");
  }
  const { data, error } = await auth.supabase
    .from("warehouses")
    .select("id, code, name, storage_locations(id, code, name)")
    .eq("is_active", true)
    .order("name", { ascending: true });
  if (error) throwDatabaseError(error);
  return data ?? [];
}

export async function createWarehouse(
  auth: AuthenticatedRequest,
  input: {
    code: string;
    name: string;
    initialLocationCode: string;
    initialLocationName: string;
  },
) {
  await requirePermission(auth, "warehouse.manage");
  const { data, error } = await auth.supabase.rpc("create_warehouse", {
    p_code: input.code.toUpperCase(),
    p_name: input.name,
    p_location_code: input.initialLocationCode.toUpperCase(),
    p_location_name: input.initialLocationName,
  });
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(500, "DATABASE_ERROR", "No se pudo crear el almacén.");
  return data;
}

export async function listBalances(
  auth: AuthenticatedRequest,
  input: {
    warehouseId?: string;
    productId?: string;
    limit: number;
    offset: number;
  },
) {
  await requirePermission(auth, "inventory.read");
  let query = auth.supabase
    .from("inventory_balances")
    .select(
      "id, product_id, warehouse_id, storage_location_id, lot_id, serial_id, quantity:quantity::text, updated_at, product:products(sku, name, tracking_mode, unit:units(code, name)), warehouse:warehouses(code, name), storage_location:storage_locations(code, name), lot:product_lots(lot_code), serial:product_serials(serial_number)",
      { count: "exact" },
    )
    .order("updated_at", { ascending: false })
    .range(input.offset, input.offset + input.limit - 1);
  if (input.warehouseId) query = query.eq("warehouse_id", input.warehouseId);
  if (input.productId) query = query.eq("product_id", input.productId);
  const { data, error, count } = await query;
  if (error) throwDatabaseError(error);
  return {
    items: data ?? [],
    total: count ?? 0,
    limit: input.limit,
    offset: input.offset,
  };
}

export async function listLowStock(
  auth: AuthenticatedRequest,
  input: {
    warehouseId?: string;
    productId?: string;
    limit: number;
    offset: number;
  },
) {
  await requirePermission(auth, "inventory.read");
  let query = auth.supabase
    .from("inventory_low_stock")
    .select(
      "product_id, sku, product_name, minimum_stock:minimum_stock::text, warehouse_id, warehouse_code, warehouse_name, available_quantity:available_quantity::text",
      { count: "exact" },
    )
    .order("sku", { ascending: true })
    .range(input.offset, input.offset + input.limit - 1);
  if (input.warehouseId) query = query.eq("warehouse_id", input.warehouseId);
  if (input.productId) query = query.eq("product_id", input.productId);
  const { data, error, count } = await query;
  if (error) throwDatabaseError(error);
  return {
    items: data ?? [],
    total: count ?? 0,
    limit: input.limit,
    offset: input.offset,
  };
}

export async function listMovements(
  auth: AuthenticatedRequest,
  input: {
    warehouseId?: string;
    productId?: string;
    limit: number;
    offset: number;
  },
) {
  await requirePermission(auth, "inventory.read");
  let query = auth.supabase
    .from("inventory_movements")
    .select(
      "id, product_id, warehouse_id, storage_location_id, movement_type, quantity:quantity::text, source_document, reason, occurred_at, product:products(sku, name), warehouse:warehouses(code, name), storage_location:storage_locations(code, name)",
      { count: "exact" },
    )
    .order("occurred_at", { ascending: false })
    .range(input.offset, input.offset + input.limit - 1);
  if (input.warehouseId) query = query.eq("warehouse_id", input.warehouseId);
  if (input.productId) query = query.eq("product_id", input.productId);
  const { data, error, count } = await query;
  if (error) throwDatabaseError(error);
  return {
    items: data ?? [],
    total: count ?? 0,
    limit: input.limit,
    offset: input.offset,
  };
}

export async function receiveInventory(
  auth: AuthenticatedRequest,
  input: {
    idempotencyKey: string;
    productId: string;
    warehouseId: string;
    storageLocationId: string;
    quantity: string;
    reason: string;
    sourceDocument: string;
    lotCode?: string;
    serialNumber?: string;
  },
) {
  await requirePermission(auth, "inventory.receive");
  const { data, error } = await auth.supabase.rpc(
    "receive_inventory_quantity",
    {
      p_idempotency_key: input.idempotencyKey,
      p_product_id: input.productId,
      p_warehouse_id: input.warehouseId,
      p_storage_location_id: input.storageLocationId,
      p_quantity: input.quantity,
      p_reason: input.reason,
      p_source_document: input.sourceDocument,
      p_lot_code: input.lotCode?.toUpperCase() ?? null,
      p_serial_number: input.serialNumber?.toUpperCase() ?? null,
    },
  );
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(
      500,
      "DATABASE_ERROR",
      "No se pudo registrar la entrada.",
    );
  return data;
}
