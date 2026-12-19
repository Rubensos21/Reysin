import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { authenticateRequest } from "../../../src/server/auth/request-auth.js";
import { HttpError } from "../../../src/server/errors/http-error.js";
import { respondWithError } from "../../../src/server/http/respond-error.js";
import { receiveInventory } from "../../../src/server/modules/inventory/inventory-service.js";
import { receiptSchema } from "../../../src/server/modules/inventory/schemas.js";

const idempotencyKeySchema = z.string().trim().min(1).max(128);

export default async function receiptsHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    respondWithError(
      new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido."),
      res,
    );
    return;
  }
  try {
    const auth = await authenticateRequest(req);
    const input = receiptSchema.safeParse(req.body as unknown);
    if (!input.success) throw input.error;
    const key = idempotencyKeySchema.safeParse(req.headers["idempotency-key"]);
    if (!key.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "El encabezado Idempotency-Key es obligatorio.",
      );
    }
    const result = await receiveInventory(auth, {
      ...input.data,
      idempotencyKey: key.data,
    });
    res.status(201).json({ item: result });
  } catch (error) {
    respondWithError(error, res);
  }
}
