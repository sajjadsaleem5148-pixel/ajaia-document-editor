import { ensureProfile } from "@/server/documents/service";
import { authed } from "@/server/http";

/** Returns the verified caller. Useful to confirm token verification end to end. */
export const GET = authed(async (_req, { actor }) => Response.json({ uid: actor.uid, email: actor.email }));

/** Saves the caller's profile so other users can share documents with them by email. */
export const POST = authed(async (_req, { actor, deps }) => Response.json(await ensureProfile(deps, actor)));
