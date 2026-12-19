import type { VercelRequest, VercelResponse } from "@vercel/node";
import { authenticateRequest } from "../../../../src/server/auth/request-auth.js";
import { respondWithError } from "../../../../src/server/http/respond-error.js";
import {
  createProduct,
  listProducts,
} from "../../../../src/server/modules/catalog/catalog-service.js";
import {
  productListQuerySchema,
  productSchema,
} from "../../../../src/server/modules/catalog/schemas.js";
import { HttpError } from "../../../../src/server/errors/http-error.js";

export default async function productsHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    const auth = await authenticateRequest(req);
    if (req.method === "GET") {
      const query = productListQuerySchema.safeParse(req.query);
      if (!query.success) throw query.error;
      res.status(200).json(await listProducts(auth, query.data));
      return;
    }
    if (req.method === "POST") {
      const product = productSchema.safeParse(req.body as unknown);
      if (!product.success) throw product.error;
      res.status(201).json({ item: await createProduct(auth, product.data) });
      return;
    }
    res.setHeader("Allow", "GET, POST");
    throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
  } catch (error) {
    respondWithError(error, res);
  }
}
