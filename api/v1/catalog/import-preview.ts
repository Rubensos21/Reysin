import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { authenticateRequest } from "../../../src/server/auth/request-auth.js";
import { requirePermission } from "../../../src/server/auth/user-access.js";
import { HttpError } from "../../../src/server/errors/http-error.js";
import { respondWithError } from "../../../src/server/http/respond-error.js";
import {
  createCatalogImportPreview,
  markExistingProducts,
  maxWorkbookBytes,
} from "../../../src/server/modules/catalog/excel-import-preview.js";

const maxBase64Length = Math.ceil(maxWorkbookBytes() / 3) * 4;
const requestSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  fileBase64: z
    .string()
    .min(4)
    .max(maxBase64Length)
    .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
});

export default async function catalogImportPreviewHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    }

    const auth = await authenticateRequest(req);
    await requirePermission(auth, "catalog.manage");

    const parsed = requestSchema.safeParse(req.body as unknown);
    if (!parsed.success) throw parsed.error;
    if (!parsed.data.fileName.toLocaleLowerCase("es-MX").endsWith(".xlsx")) {
      throw new HttpError(
        400,
        "UNSUPPORTED_FILE_TYPE",
        "Solo se aceptan libros .xlsx.",
      );
    }

    const buffer = Buffer.from(parsed.data.fileBase64, "base64");
    if (buffer.toString("base64") !== parsed.data.fileBase64) {
      throw new HttpError(
        400,
        "INVALID_FILE_ENCODING",
        "El archivo no se pudo decodificar.",
      );
    }
    const preview = await createCatalogImportPreview(
      buffer,
      parsed.data.fileName,
    );
    const candidateSkus = [
      ...new Set(
        preview.rows
          .flatMap((row) => (row.candidateSku ? [row.candidateSku] : []))
          .slice(0, 1_000),
      ),
    ];

    if (candidateSkus.length === 0) {
      res.status(200).json({ preview });
      return;
    }

    const { data, error } = await auth.supabase
      .from("products")
      .select("sku, name")
      .in("sku", candidateSkus);
    if (error) {
      throw new HttpError(
        500,
        "CATALOG_LOOKUP_FAILED",
        "No se pudieron contrastar los SKU con el catálogo actual.",
      );
    }
    res.status(200).json({
      preview: markExistingProducts(preview, data ?? []),
    });
  } catch (error) {
    respondWithError(error, res);
  }
}
