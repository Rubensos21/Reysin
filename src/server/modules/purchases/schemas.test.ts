import { describe, expect, it } from "vitest";
import {
  purchaseSchema,
  purchaseReceiptSchema,
  supplierSchema,
} from "./schemas.js";

describe("supplier and purchase schemas", () => {
  it("normalizes supplier codes and validates email addresses", () => {
    expect(
      supplierSchema.parse({
        code: "ab-12",
        name: "Proveedor",
        email: "compras@example.com",
      }),
    ).toMatchObject({ code: "AB-12", email: "compras@example.com" });
    expect(
      supplierSchema.safeParse({ code: "P-1", name: "Proveedor", email: "mal" })
        .success,
    ).toBe(false);
  });

  it("preserves purchase decimals as strings and rejects duplicate products", () => {
    const input = {
      purchaseNumber: "OC-1",
      supplierId: "11111111-1111-4111-8111-111111111111",
      warehouseId: "22222222-2222-4222-8222-222222222222",
      items: [
        {
          productId: "33333333-3333-4333-8333-333333333333",
          quantity: "2.125",
          unitCost: "123.4567",
        },
      ],
    };
    expect(purchaseSchema.parse(input).items[0]).toMatchObject({
      quantity: "2.125",
      unitCost: "123.4567",
    });
    expect(
      purchaseSchema.safeParse({
        ...input,
        items: [...input.items, ...input.items],
      }).success,
    ).toBe(false);
    expect(
      purchaseSchema.safeParse({
        ...input,
        items: [{ ...input.items[0], quantity: 2 }],
      }).success,
    ).toBe(false);
  });

  it("requires item dimensions during purchase receipt validation", () => {
    const valid = {
      itemId: "33333333-3333-4333-8333-333333333333",
      storageLocationId: "44444444-4444-4444-8444-444444444444",
      quantity: "0.5",
      reason: "Recepción parcial",
    };
    expect(purchaseReceiptSchema.safeParse(valid).success).toBe(true);
    expect(
      purchaseReceiptSchema.safeParse({ ...valid, quantity: "0" }).success,
    ).toBe(false);
  });
});
