import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { authenticateRequest } from "../../src/server/auth/request-auth.js";
import { requirePermission } from "../../src/server/auth/user-access.js";
import { respondWithError } from "../../src/server/http/respond-error.js";
import { HttpError } from "../../src/server/errors/http-error.js";
import {
  edit,
  query,
  readSheet,
  saveSheet,
  sheet,
  names,
} from "../../src/server/modules/workbook/service.js";
import {
  captureSchema,
  saveCapture,
} from "../../src/server/modules/workbook/capture.js";
import { forms } from "../../src/server/modules/workbook/forms.js";
import {
  downloadWorkbook,
  mime,
} from "../../src/server/modules/workbook/export.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    if (!["GET", "POST", "PATCH"].includes(req.method ?? "")) {
      res.setHeader("Allow", "GET, POST, PATCH");
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    }
    const auth = await authenticateRequest(req);
    await requirePermission(auth, "workbook.read");
    if (req.method === "GET") {
      const view = z
        .enum(["capture", "export"])
        .optional()
        .parse(req.query.view);
      if (view === "export") {
        const bytes = await downloadWorkbook(auth);
        res.setHeader("Content-Type", mime);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="INVENTARIO REYQUIN.xlsx"',
        );
        res.status(200).end(bytes);
        return;
      }
      if (view === "capture") {
        await requirePermission(auth, "workbook.edit");
        const name = z.enum(names).parse(req.query.name);
        const s = await sheet(auth, name);
        res.status(200).json({ forms: forms(name, s), revision: s.revision });
        return;
      }
      res.status(200).json(await readSheet(auth, query.parse(req.query)));
      return;
    }
    await requirePermission(auth, "workbook.edit");
    if (req.method === "POST") {
      if (Buffer.byteLength(JSON.stringify(req.body ?? {})) > 64000)
        throw new HttpError(
          413,
          "BODY_LIMIT",
          "La captura es demasiado grande.",
        );
      res
        .status(200)
        .json(
          await saveCapture(
            auth,
            captureSchema.parse(req.body),
            req.headers["idempotency-key"],
          ),
        );
      return;
    }
    res.status(200).json(await saveSheet(auth, edit.parse(req.body)));
  } catch (e) {
    respondWithError(e, res);
  }
}
