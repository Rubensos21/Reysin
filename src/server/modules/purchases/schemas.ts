import { z } from "zod";

const decimal = (integerDigits: number, places: number) =>
  z
    .string()
    .regex(
      new RegExp(
        `^(?:0|[1-9]\\d{0,${integerDigits - 1}})(?:\\.\\d{1,${places}})?$`,
      ),
    );

export const supplierSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(1).max(180),
  taxId: z.string().trim().max(64).nullable().optional(),
  contactName: z.string().trim().max(120).nullable().optional(),
  email: z.string().trim().email().max(254).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const supplierListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const purchaseSchema = z.object({
  purchaseNumber: z.string().trim().min(1).max(64),
  supplierId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  supplierReference: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: decimal(10, 4).refine((value) => !/^0(?:\.0+)?$/.test(value)),
        unitCost: decimal(10, 4),
      }),
    )
    .min(1)
    .max(100)
    .refine(
      (items) =>
        new Set(items.map((item) => item.productId)).size === items.length,
    ),
});

export const purchaseListQuerySchema = z.object({
  warehouseId: z.string().uuid().optional(),
  status: z
    .enum(["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"])
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const purchaseReceiptSchema = z.object({
  itemId: z.string().uuid(),
  storageLocationId: z.string().uuid(),
  quantity: decimal(10, 4).refine((value) => !/^0(?:\.0+)?$/.test(value)),
  reason: z.string().trim().min(1).max(500),
  lotCode: z.string().trim().min(1).max(120).optional(),
  serialNumber: z.string().trim().min(1).max(120).optional(),
});

export const idempotencyKeySchema = z.string().trim().min(1).max(128);

export type SupplierInput = z.infer<typeof supplierSchema>;
export type PurchaseInput = z.infer<typeof purchaseSchema>;
export type PurchaseReceiptInput = z.infer<typeof purchaseReceiptSchema>;
