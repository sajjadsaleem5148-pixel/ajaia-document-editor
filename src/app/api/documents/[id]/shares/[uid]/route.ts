import { revokeShare } from "@/server/documents/service";
import { authed } from "@/server/http";
import { idSchema } from "@/server/schemas";

/** DELETE /api/documents/:id/shares/:uid: revoke access. Owner only. */
export const DELETE = authed<{ id: string; uid: string }>(async (_req, { actor, deps }, { id, uid }) =>
  Response.json(await revokeShare(deps, actor, idSchema.parse(id), idSchema.parse(uid))),
);
