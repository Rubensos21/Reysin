import { z } from "zod";

export const inviteUserSchema = z.object({
  email: z.string().trim().email().max(254),
  roleCode: z.string().regex(/^[a-z][a-z0-9_.-]{1,63}$/),
});

export const roleAssignmentSchema = z.object({
  roleCode: z.string().regex(/^[a-z][a-z0-9_.-]{1,63}$/),
});

export const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(50),
});
