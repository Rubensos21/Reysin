import type { AuthenticatedRequest } from "../../auth/request-auth.js";
import { requirePermission } from "../../auth/user-access.js";
import { throwDatabaseError } from "../../database/throw-database-error.js";
import { HttpError } from "../../errors/http-error.js";
import type { ProductInput, ProductUpdateInput } from "./schemas.js";

export async function listProducts(
  auth: AuthenticatedRequest,
  input: {
    search?: string;
    activeOnly?: boolean;
    limit: number;
    offset: number;
  },
) {
  await requirePermission(auth, "catalog.read");
  let query = auth.supabase
    .from("products")
    .select(
      "id, sku, name, description, product_type, tracking_mode, sale_price:sale_price::text, minimum_stock:minimum_stock::text, is_active, category:categories(id, code, name), brand:brands(id, name), unit:units(id, code, name, decimal_places)",
      { count: "exact" },
    )
    .order("sku", { ascending: true })
    .range(input.offset, input.offset + input.limit - 1);
  if (input.activeOnly) query = query.eq("is_active", true);
  if (input.search) {
    const skuPattern = input.search
      .replaceAll("%", "\\%")
      .replaceAll("_", "\\_");
    query = query.ilike("sku", `%${skuPattern}%`);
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

export async function createProduct(
  auth: AuthenticatedRequest,
  input: ProductInput,
) {
  await requirePermission(auth, "catalog.manage");
  const { data, error } = await auth.supabase
    .from("products")
    .insert({
      sku: input.sku,
      name: input.name,
      description: input.description ?? null,
      category_id: input.categoryId,
      brand_id: input.brandId ?? null,
      unit_id: input.unitId,
      product_type: input.productType,
      tracking_mode: input.trackingMode,
      sale_price: input.salePrice,
      minimum_stock: input.minimumStock,
    })
    .select(
      "id, sku, name, product_type, tracking_mode, sale_price:sale_price::text, minimum_stock:minimum_stock::text, is_active",
    )
    .single();
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(500, "DATABASE_ERROR", "No se pudo crear el producto.");
  return data;
}

export async function updateProduct(
  auth: AuthenticatedRequest,
  id: string,
  input: ProductUpdateInput,
) {
  await requirePermission(auth, "catalog.manage");
  const updates: {
    sku?: string;
    name?: string;
    description?: string | null;
    category_id?: string;
    brand_id?: string | null;
    unit_id?: string;
    product_type?: ProductInput["productType"];
    tracking_mode?: ProductInput["trackingMode"];
    sale_price?: string;
    minimum_stock?: string;
    is_active?: boolean;
  } = {};
  if (input.sku !== undefined) updates.sku = input.sku;
  if (input.name !== undefined) updates.name = input.name;
  if (input.description !== undefined) updates.description = input.description;
  if (input.categoryId !== undefined) updates.category_id = input.categoryId;
  if (input.brandId !== undefined) updates.brand_id = input.brandId;
  if (input.unitId !== undefined) updates.unit_id = input.unitId;
  if (input.productType !== undefined) updates.product_type = input.productType;
  if (input.trackingMode !== undefined)
    updates.tracking_mode = input.trackingMode;
  if (input.salePrice !== undefined) updates.sale_price = input.salePrice;
  if (input.minimumStock !== undefined)
    updates.minimum_stock = input.minimumStock;
  if (input.isActive !== undefined) updates.is_active = input.isActive;

  const { data, error } = await auth.supabase
    .from("products")
    .update(updates)
    .eq("id", id)
    .select(
      "id, sku, name, product_type, tracking_mode, sale_price:sale_price::text, minimum_stock:minimum_stock::text, is_active",
    )
    .maybeSingle();
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(404, "NOT_FOUND", "No se encontró el producto.");
  return data;
}

export async function listReferences(
  auth: AuthenticatedRequest,
  table: "categories" | "brands" | "units",
) {
  await requirePermission(auth, "catalog.read");
  const { data, error } = await auth.supabase
    .from(table)
    .select("id, code, name, is_active")
    .eq("is_active", true)
    .order("name", { ascending: true });
  if (error) throwDatabaseError(error);
  return data ?? [];
}

export async function createReference(
  auth: AuthenticatedRequest,
  table: "categories" | "brands",
  input: { code: string; name: string; description?: string | null },
) {
  await requirePermission(auth, "catalog.manage");
  const { data, error } = await auth.supabase
    .from(table)
    .insert({
      code: input.code,
      name: input.name,
      description: input.description ?? null,
    })
    .select("id, code, name, is_active")
    .single();
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(
      500,
      "DATABASE_ERROR",
      "No se pudo crear el elemento de catálogo.",
    );
  return data;
}

export async function createUnit(
  auth: AuthenticatedRequest,
  input: { code: string; name: string; decimalPlaces: number },
) {
  await requirePermission(auth, "catalog.manage");
  const { data, error } = await auth.supabase
    .from("units")
    .insert({
      code: input.code,
      name: input.name,
      decimal_places: input.decimalPlaces,
    })
    .select("id, code, name, decimal_places, is_active")
    .single();
  if (error) throwDatabaseError(error);
  if (!data)
    throw new HttpError(500, "DATABASE_ERROR", "No se pudo crear la unidad.");
  return data;
}
