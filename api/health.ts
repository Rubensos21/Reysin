import type { VercelRequest, VercelResponse } from "@vercel/node";

export default function healthHandler(
  req: VercelRequest,
  res: VercelResponse,
): void {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({
      error: { code: "METHOD_NOT_ALLOWED", message: "Método no permitido." },
    });
    return;
  }

  res.status(200).json({ status: "ok", apiVersion: "v1" });
}
