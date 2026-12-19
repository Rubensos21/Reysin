import { HttpError } from "../errors/http-error.js";

export function throwDatabaseError(error: {
  code?: string;
  message?: string;
}): never {
  if (error.code === "23505") {
    throw new HttpError(
      409,
      "CONFLICT",
      "Ya existe un registro con ese código.",
    );
  }
  if (
    error.code === "23503" ||
    error.code === "23514" ||
    error.code === "22023"
  ) {
    if (error.message === "LAST_SYSTEM_ADMIN") {
      throw new HttpError(
        409,
        "CONFLICT",
        "No se puede revocar el último administrador del sistema.",
      );
    }
    if (error.message === "RECEIPT_EXCEEDS_ORDERED_QUANTITY") {
      throw new HttpError(
        409,
        "CONFLICT",
        "La recepción supera la cantidad pendiente de la compra.",
      );
    }
    if (error.message === "PURCHASE_NOT_RECEIVABLE") {
      throw new HttpError(
        409,
        "CONFLICT",
        "La compra ya está recibida o cancelada.",
      );
    }
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Los datos no cumplen las reglas del catálogo.",
    );
  }
  if (error.code === "42501") {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "No tienes permiso para esta operación.",
    );
  }
  if (error.code === "P0002") {
    throw new HttpError(
      404,
      "NOT_FOUND",
      "No se encontró el registro solicitado.",
    );
  }
  throw new HttpError(
    500,
    "DATABASE_ERROR",
    "No se pudo completar la operación.",
  );
}
