import { describe, expect, it } from "vitest";
import { productSchema } from "./schemas.js";

const validProduct = {
  sku: "BAT-001",
  name: "Producto real",
  categoryId: "e4721c42-a3be-45d5-90fb-2f4c87250ceb",
  unitId: "9f4bde03-687c-4364-9e2b-9148ee1264df",
  productType: "SALEABLE",
  trackingMode: "QUANTITY",
  salePrice: "1249.50",
  minimumStock: "2.5",
};

describe("productSchema", () => {
  it("accepts money and stock quantities as decimal strings", () => {
    expect(productSchema.parse(validProduct)).toMatchObject({
      salePrice: "1249.50",
      minimumStock: "2.5",
    });
  });

  it("rejects JavaScript numbers for money and quantity", () => {
    expect(
      productSchema.safeParse({ ...validProduct, salePrice: 1249.5 }).success,
    ).toBe(false);
    expect(
      productSchema.safeParse({ ...validProduct, minimumStock: 2.5 }).success,
    ).toBe(false);
  });

  it("enforces the database precision before writing", () => {
    expect(
      productSchema.safeParse({ ...validProduct, salePrice: "1249.501" })
        .success,
    ).toBe(false);
    expect(
      productSchema.safeParse({ ...validProduct, minimumStock: "12345678901" })
        .success,
    ).toBe(false);
  });
});
