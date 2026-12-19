import { z } from "zod";

const codeSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .transform((value) => value.toUpperCase());

export const referenceSchema = z.object({
  code: codeSchema,
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
});

export const unitSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(16)
    .transform((value) => value.toLowerCase()),
  name: z.string().trim().min(1).max(64),
  decimalPlaces: z.number().int().min(0).max(4).default(0),
});

const decimalString = (integerDigits: number, precision: number) =>
  z
    .string()
    .regex(
      new RegExp(
        `^(?:0|[1-9]\\d{0,${integerDigits - 1}})(?:\\.\\d{1,${precision}})?$`,
      ),
    );

export const productSchema = z.object({
  sku: codeSchema,
  name: z.string().trim().min(1).max(180),
  description: z.string().trim().max(2000).nullable().optional(),
  categoryId: z.string().uuid(),
  brandId: z.string().uuid().nullable().optional(),
  unitId: z.string().uuid(),
  productType: z.enum(["SALEABLE", "MATERIAL", "REBUILT"]),
  trackingMode: z.enum(["QUANTITY", "SERIAL", "LOT"]),
  salePrice: decimalString(12, 2),
  minimumStock: decimalString(10, 4),
});

export const productUpdateSchema = productSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    {
      message: "Debe proporcionar al menos un campo para actualizar.",
    },
  );

export const productListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  activeOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export type ProductInput = z.infer<typeof productSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
