import { z } from "zod";
import { HttpError } from "../errors/http-error.js";

const serverEnvironmentSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(1).optional(),
  ),
});

export function getServerEnvironment() {
  const result = serverEnvironmentSchema.safeParse(process.env);
  if (!result.success) {
    const missing = result.error.issues
      .map((issue) => issue.path.join("."))
      .join(", ");
    throw new HttpError(
      503,
      "SERVICE_NOT_CONFIGURED",
      `Falta configurar: ${missing}.`,
    );
  }
  return result.data;
}
