import type { VercelRequest, VercelResponse } from "@vercel/node";
import { authenticateRequest } from "../../../src/server/auth/request-auth.js";
import { respondWithError } from "../../../src/server/http/respond-error.js";
import { HttpError } from "../../../src/server/errors/http-error.js";
import {
  createReference,
  listReferences,
} from "../../../src/server/modules/catalog/catalog-service.js";
import { referenceSchema } from "../../../src/server/modules/catalog/schemas.js";

export default async function categoriesHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    const auth = await authenticateRequest(req);
    if (req.method === "GET") {
      res.status(200).json({ items: await listReferences(auth, "categories") });
      return;
    }
    if (req.method === "POST") {
      const input = referenceSchema.safeParse(req.body as unknown);
      if (!input.success) throw input.error;
      res
        .status(201)
        .json({ item: await createReference(auth, "categories", input.data) });
      return;
    }
    res.setHeader("Allow", "GET, POST");
    throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
  } catch (error) {
    respondWithError(error, res);
  }
}
