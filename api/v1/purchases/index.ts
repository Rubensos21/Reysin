import type { VercelRequest, VercelResponse } from "@vercel/node";
import { authenticateRequest } from "../../../src/server/auth/request-auth.js";
import { HttpError } from "../../../src/server/errors/http-error.js";
import { respondWithError } from "../../../src/server/http/respond-error.js";
import {
  createPurchase,
  listPurchases,
} from "../../../src/server/modules/purchases/purchases-service.js";
import {
  idempotencyKeySchema,
  purchaseListQuerySchema,
  purchaseSchema,
} from "../../../src/server/modules/purchases/schemas.js";

export default async function purchasesHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    const auth = await authenticateRequest(req);
    if (req.method === "GET") {
      const query = purchaseListQuerySchema.safeParse(req.query);
      if (!query.success) throw query.error;
      res.status(200).json(await listPurchases(auth, query.data));
      return;
    }
    if (req.method === "POST") {
      const key = idempotencyKeySchema.safeParse(
        req.headers["idempotency-key"],
      );
      if (!key.success) throw key.error;
      const input = purchaseSchema.safeParse(req.body as unknown);
      if (!input.success) throw input.error;
      res.status(201).json({
        item: await createPurchase(auth, key.data, input.data),
      });
      return;
    }
    res.setHeader("Allow", "GET, POST");
    throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
  } catch (error) {
    respondWithError(error, res);
  }
}
