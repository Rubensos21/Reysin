import type { VercelRequest, VercelResponse } from "@vercel/node";
import { authenticateRequest } from "../../../src/server/auth/request-auth.js";
import { respondWithError } from "../../../src/server/http/respond-error.js";
import { getCurrentUser } from "../../../src/server/modules/auth/get-current-user.js";

export default async function meHandler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({
      error: { code: "METHOD_NOT_ALLOWED", message: "Método no permitido." },
    });
    return;
  }

  try {
    const auth = await authenticateRequest(req);
    res.status(200).json(await getCurrentUser(auth));
  } catch (error) {
    respondWithError(error, res);
  }
}
