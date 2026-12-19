import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { authenticateRequest } from "../../../../src/server/auth/request-auth.js";
import { HttpError } from "../../../../src/server/errors/http-error.js";
import { respondWithError } from "../../../../src/server/http/respond-error.js";
import { updateProduct } from "../../../../src/server/modules/catalog/catalog-service.js";
import { productUpdateSchema } from "../../../../src/server/modules/catalog/schemas.js";

const idSchema = z.string().uuid();

export default async function productHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    if (req.method !== "PATCH") {
      res.setHeader("Allow", "PATCH");
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    }

    const auth = await authenticateRequest(req);
    const id = idSchema.safeParse(req.query.id);
    if (!id.success) throw id.error;
    const input = productUpdateSchema.safeParse(req.body as unknown);
    if (!input.success) throw input.error;
    res.status(200).json({
      item: await updateProduct(auth, id.data, input.data),
    });
  } catch (error) {
    respondWithError(error, res);
  }
}
