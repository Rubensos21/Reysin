import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { authenticateRequest } from "../../../../src/server/auth/request-auth.js";
import { HttpError } from "../../../../src/server/errors/http-error.js";
import { respondWithError } from "../../../../src/server/http/respond-error.js";
import { receivePurchaseItem } from "../../../../src/server/modules/purchases/purchases-service.js";
import {
  idempotencyKeySchema,
  purchaseReceiptSchema,
} from "../../../../src/server/modules/purchases/schemas.js";

const idSchema = z.string().uuid();

export default async function purchaseReceiptsHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    }
    const auth = await authenticateRequest(req);
    const id = idSchema.safeParse(req.query.id);
    if (!id.success) throw id.error;
    const key = idempotencyKeySchema.safeParse(req.headers["idempotency-key"]);
    if (!key.success) throw key.error;
    const input = purchaseReceiptSchema.safeParse(req.body as unknown);
    if (!input.success) throw input.error;
    res.status(200).json({
      item: await receivePurchaseItem(auth, key.data, id.data, input.data),
    });
  } catch (error) {
    respondWithError(error, res);
  }
}
