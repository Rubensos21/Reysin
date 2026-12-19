import { z } from "zod";

const decimalQuantity = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,4})?$/)
  .refine((value) => value !== "0" && !/^0(?:\.0+)?$/.test(value));

export const warehouseSchema = z.object({
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(120),
  initialLocationCode: z.string().trim().min(1).max(32),
  initialLocationName: z.string().trim().min(1).max(120),
});

export const receiptSchema = z.object({
  productId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  storageLocationId: z.string().uuid(),
  quantity: decimalQuantity,
  reason: z.string().trim().min(1).max(500),
  sourceDocument: z.string().trim().min(1).max(120),
  lotCode: z.string().trim().min(1).max(120).optional(),
  serialNumber: z.string().trim().min(1).max(120).optional(),
});

export const inventoryListQuerySchema = z.object({
  warehouseId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
