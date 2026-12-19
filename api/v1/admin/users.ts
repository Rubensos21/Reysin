import type { VercelRequest, VercelResponse } from "@vercel/node";
import { authenticateRequest } from "../../../src/server/auth/request-auth.js";
import { HttpError } from "../../../src/server/errors/http-error.js";
import { respondWithError } from "../../../src/server/http/respond-error.js";
import {
  inviteUser,
  listAdminUsers,
} from "../../../src/server/modules/users/users-service.js";
import {
  inviteUserSchema,
  userListQuerySchema,
} from "../../../src/server/modules/users/schemas.js";

export default async function adminUsersHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    const auth = await authenticateRequest(req);
    if (req.method === "GET") {
      const query = userListQuerySchema.safeParse(req.query);
      if (!query.success) throw query.error;
      res.status(200).json(await listAdminUsers(auth, query.data));
      return;
    }
    if (req.method === "POST") {
      const input = inviteUserSchema.safeParse(req.body as unknown);
      if (!input.success) throw input.error;
      res.status(201).json({ item: await inviteUser(auth, input.data) });
      return;
    }
    res.setHeader("Allow", "GET, POST");
    throw new HttpError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
  } catch (error) {
    respondWithError(error, res);
  }
}
