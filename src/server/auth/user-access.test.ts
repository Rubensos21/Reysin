import { describe, expect, it } from "vitest";
import { HttpError } from "../errors/http-error.js";
import { assertPermission } from "./user-access.js";

describe("assertPermission", () => {
  it("allows a permission granted through persisted access data", () => {
    expect(() =>
      assertPermission(["inventory.read", "catalog.read"], "inventory.read"),
    ).not.toThrow();
  });

  it("rejects a permission that is not assigned", () => {
    expect(() =>
      assertPermission(["inventory.read"], "inventory.adjust"),
    ).toThrowError(HttpError);
  });
});
