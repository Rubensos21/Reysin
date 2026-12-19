import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { authenticateRequest } from "../../../../../src/server/auth/request-auth.js";
import { HttpError } from "../../../../../src/server/errors/http-error.js";
import { respondWithError } from "../../../../../src/server/http/respond-error.js";
import { changeUserRole } from "../../../../../src/server/modules/users/users-service.js";
import { roleAssignmentSchema } from "../../../../../src/server/modules/users/schemas.js";

const idSchema = z.string().uuid();

export default async function adminUserRolesHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    if (req.method !== "POST" && req.method !== "DELETE") {
      res.setHeader("Allow", "POST, DELETE");
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    }
    const auth = await authenticateRequest(req);
    const id = idSchema.safeParse(req.query.id);
    if (!id.success) throw id.error;
    const input = roleAssignmentSchema.safeParse(req.body as unknown);
    if (!input.success) throw input.error;
    res.status(200).json({
      item: await changeUserRole(
        auth,
        id.data,
        input.data.roleCode,
        req.method === "POST" ? "assign" : "revoke",
      ),
    });
  } catch (error) {
    respondWithError(error, res);
  }
}
