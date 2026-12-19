import { ZodError } from "zod";
import type { VercelResponse } from "@vercel/node";
import { HttpError } from "../errors/http-error.js";

export function respondWithError(error: unknown, res: VercelResponse): void {
  if (error instanceof HttpError) {
    res
      .status(error.status)
      .json({ error: { code: error.code, message: error.message } });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "La solicitud no tiene un formato válido.",
      },
    });
    return;
  }

  const requestId = crypto.randomUUID();
  console.error(JSON.stringify({ event: "request_failed", requestId }));
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Ocurrió un error inesperado.",
      requestId,
    },
  });
}
