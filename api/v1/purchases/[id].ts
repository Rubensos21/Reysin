import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { authenticateRequest } from "../../../src/server/auth/request-auth.js";
import { HttpError } from "../../../src/server/errors/http-error.js";
import { respondWithError } from "../../../src/server/http/respond-error.js";
import { getPurchase } from "../../../src/server/modules/purchases/purchases-service.js";

const idSchema = z.string().uuid();

export default async function purchaseHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    }
    const auth = await authenticateRequest(req);
    const id = idSchema.safeParse(req.query.id);
    if (!id.success) throw id.error;
    res.status(200).json({ item: await getPurchase(auth, id.data) });
  } catch (error) {
    respondWithError(error, res);
  }
}
