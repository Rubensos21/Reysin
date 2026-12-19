import type { VercelRequest, VercelResponse } from "@vercel/node";
import { authenticateRequest } from "../../../src/server/auth/request-auth.js";
import { respondWithError } from "../../../src/server/http/respond-error.js";
import { HttpError } from "../../../src/server/errors/http-error.js";
import { listMovements } from "../../../src/server/modules/inventory/inventory-service.js";
import { inventoryListQuerySchema } from "../../../src/server/modules/inventory/schemas.js";

export default async function movementsHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    respondWithError(
      new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido."),
      res,
    );
    return;
  }
  try {
    const auth = await authenticateRequest(req);
    const query = inventoryListQuerySchema.safeParse(req.query);
    if (!query.success) throw query.error;
    res.status(200).json(await listMovements(auth, query.data));
  } catch (error) {
    respondWithError(error, res);
  }
}
