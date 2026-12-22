import { shareDocument } from "@/server/documents/service";
import { authed, readJson } from "@/server/http";
import { idSchema, shareSchema } from "@/server/schemas";

/** POST /api/documents/:id/shares: `{ email }`. Owner only. */
export const POST = authed<{ id: string }>(async (req, { actor, deps }, { id }) => {
  const docId = idSchema.parse(id);
  const { email } = await readJson(req, shareSchema);
  return Response.json(await shareDocument(deps, actor, docId, email), { status: 201 });
});
