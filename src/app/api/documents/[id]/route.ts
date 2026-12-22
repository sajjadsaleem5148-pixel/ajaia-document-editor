import { deleteDocument, getDocument, updateDocument } from "@/server/documents/service";
import { authed, readJson } from "@/server/http";
import { idSchema, updateDocumentSchema } from "@/server/schemas";

type Params = { id: string };

export const GET = authed<Params>(async (_req, { actor, deps }, { id }) =>
  Response.json(await getDocument(deps, actor, idSchema.parse(id))),
);

/** PATCH /api/documents/:id: `{ version, title?, content? }`; 409 when `version` is stale. */
export const PATCH = authed<Params>(async (req, { actor, deps }, { id }) => {
  const docId = idSchema.parse(id);
  const input = await readJson(req, updateDocumentSchema);
  return Response.json(await updateDocument(deps, actor, docId, input));
});

export const DELETE = authed<Params>(async (_req, { actor, deps }, { id }) => {
  await deleteDocument(deps, actor, idSchema.parse(id));
  return new Response(null, { status: 204 });
});
