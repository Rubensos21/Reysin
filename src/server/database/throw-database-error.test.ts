import { describe, expect, it } from "vitest";
import { throwDatabaseError } from "./throw-database-error.js";

describe("database business error mapping", () => {
  it("maps last administrator revocation to a conflict", () => {
    try {
      throwDatabaseError({ code: "22023", message: "LAST_SYSTEM_ADMIN" });
    } catch (error) {
      expect(error).toMatchObject({
        status: 409,
        code: "CONFLICT",
        message: "No se puede revocar el último administrador del sistema.",
      });
    }
  });

  it("maps purchase over-receipt to a conflict", () => {
    try {
      throwDatabaseError({
        code: "22023",
        message: "RECEIPT_EXCEEDS_ORDERED_QUANTITY",
      });
    } catch (error) {
      expect(error).toMatchObject({ status: 409, code: "CONFLICT" });
    }
  });
});
