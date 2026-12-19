import type { VercelRequest, VercelResponse } from "@vercel/node";
import { authenticateRequest } from "../../src/server/auth/request-auth.js";
import { respondWithError } from "../../src/server/http/respond-error.js";
import { HttpError } from "../../src/server/errors/http-error.js";
import {
  createWarehouse,
  listWarehouses,
} from "../../src/server/modules/inventory/inventory-service.js";
import { warehouseSchema } from "../../src/server/modules/inventory/schemas.js";

export default async function warehousesHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    const auth = await authenticateRequest(req);
    if (req.method === "GET") {
      res.status(200).json({ items: await listWarehouses(auth) });
      return;
    }
    if (req.method === "POST") {
      const input = warehouseSchema.safeParse(req.body as unknown);
      if (!input.success) throw input.error;
      res.status(201).json({ item: await createWarehouse(auth, input.data) });
      return;
    }
    res.setHeader("Allow", "GET, POST");
    throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
  } catch (error) {
    respondWithError(error, res);
  }
}
