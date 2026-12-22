import { z } from "zod";

/** Firestore documents max out at 1 MiB; keep content comfortably below that. */
export const MAX_CONTENT_CHARS = 900_000;
export const MAX_TITLE_CHARS = 200;

export const titleSchema = z
  .string()
  .trim()
  .min(1, "Title cannot be empty.")
  .max(MAX_TITLE_CHARS, `Title must be at most ${MAX_TITLE_CHARS} characters.`);

/** Tiptap JSON document. Structure is checked against the editor schema in the service. */
export const contentSchema = z
  .object({ type: z.literal("doc"), content: z.array(z.unknown()).optional() })
  .loose();

export const createDocumentSchema = z
  .object({
    title: titleSchema.optional(),
    content: contentSchema.optional(),
  })
  .strict();

export const updateDocumentSchema = z
  .object({
    version: z.int().min(1),
    title: titleSchema.optional(),
    content: contentSchema.optional(),
  })
  .strict()
  .refine((v) => v.title !== undefined || v.content !== undefined, {
    message: "Nothing to update: send a title or content.",
  });

export const shareSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email("Enter a valid email address.")),
  })
  .strict();

export const idSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/, "Invalid id.");

export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;
export type TiptapDoc = z.infer<typeof contentSchema>;
