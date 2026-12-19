import { describe, expect, it } from "vitest";
import { HttpError } from "../errors/http-error.js";
import { parseBearerToken } from "./request-auth.js";

describe("parseBearerToken", () => {
  it("returns the token from a bearer authorization header", () => {
    expect(parseBearerToken("Bearer eyJhbGciOiJIUzI1NiJ9")).toBe(
      "eyJhbGciOiJIUzI1NiJ9",
    );
  });

  it.each([undefined, "Basic abc", "Bearer ", "Bearer token extra"])(
    "rejects an invalid header: %s",
    (header) => {
      expect(() => parseBearerToken(header)).toThrowError(HttpError);
      try {
        parseBearerToken(header);
      } catch (error) {
        expect(error).toMatchObject({ status: 401, code: "UNAUTHENTICATED" });
      }
    },
  );
});
