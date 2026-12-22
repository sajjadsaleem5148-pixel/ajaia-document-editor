import { createDocument, listDocuments } from "@/server/documents/service";
import { authed, readJson } from "@/server/http";
import { createDocumentSchema } from "@/server/schemas";

/** GET /api/documents: documents the caller owns and documents shared with them. */
export const GET = authed(async (_req, { actor, deps }) => Response.json(await listDocuments(deps, actor)));

/** POST /api/documents: create a document owned by the caller. */
export const POST = authed(async (req, { actor, deps }) => {
  const input = await readJson(req, createDocumentSchema);
  return Response.json(await createDocument(deps, actor, input), { status: 201 });
});
