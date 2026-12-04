import { z } from "zod";
import { UuidSchema } from "./common.js";

export const TagColorSchema = z.enum([
  "slate",
  "blue",
  "cyan",
  "violet",
  "amber",
  "green",
  "emerald",
  "red",
  "pink",
  "orange",
]);

export const TagSchema = z.object({
  id: UuidSchema,
  name: z.string(),
  color: z.string(),
});

export type Tag = z.infer<typeof TagSchema>;

export const CreateTagRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    color: TagColorSchema.default("slate"),
  })
  .strict();

export const UpdateTagRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    color: TagColorSchema.optional(),
  })
  .strict();

export const TagListResponseSchema = z.object({
  items: z.array(TagSchema),
});
