import { describe, expect, it } from "vitest";
import { receiptSchema } from "./schemas.js";

const validReceipt = {
  productId: "e4721c42-a3be-45d5-90fb-2f4c87250ceb",
  warehouseId: "9f4bde03-687c-4364-9e2b-9148ee1264df",
  storageLocationId: "13c77954-24fc-43d0-b01b-f08a37940585",
  quantity: "1",
  reason: "Recepción de compra",
  sourceDocument: "FACTURA-001",
};

describe("receiptSchema", () => {
  it("accepts a decimal quantity string and source document", () => {
    expect(
      receiptSchema.parse({ ...validReceipt, quantity: "0.125" }).quantity,
    ).toBe("0.125");
  });

  it("rejects zero, negative values, excess precision, and numeric values", () => {
    for (const quantity of ["0", "-1", "1.12345", 1]) {
      expect(
        receiptSchema.safeParse({ ...validReceipt, quantity }).success,
      ).toBe(false);
    }
  });
});
