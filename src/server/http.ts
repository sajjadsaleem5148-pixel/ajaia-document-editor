import { unstable_rethrow } from "next/navigation";
import { ZodError, type ZodType } from "zod";

import { getDeps, type ServerDeps } from "./context";
import type { Actor } from "./documents/types";
import { AppError } from "./errors";

export function errorResponse(code: string, message: string, status: number) {
  return Response.json({ error: { code, message } }, { status });
}

/**
 * Matches AppError by shape as well as by class: a module loaded through a
 * dynamic import() can end up with its own copy of the class in the bundle.
 */
function isAppError(error: unknown): error is AppError {
  if (error instanceof AppError) return true;
  const e = error as Partial<AppError> | null;
  return (
    typeof e === "object" &&
    e !== null &&
    e.name === "AppError" &&
    typeof e.code === "string" &&
    typeof e.status === "number"
  );
}

function toResponse(error: unknown): Response {
  if (isAppError(error)) return errorResponse(error.code, error.message, error.status);
  if (error instanceof ZodError) {
    const message = error.issues[0]?.message ?? "Invalid request.";
    return errorResponse("VALIDATION_ERROR", message, 400);
  }
  console.error("Unhandled API error", error);
  return errorResponse("INTERNAL", "Something went wrong on our side. Please try again.", 500);
}

export interface RequestContext {
  actor: Actor;
  deps: ServerDeps;
}

/**
 * Wraps a route handler: verifies the Firebase ID token from the
 * `Authorization: Bearer` header, injects dependencies, and converts thrown
 * errors into `{ error: { code, message } }` responses.
 */
export function authed<P = unknown>(
  handler: (req: Request, ctx: RequestContext, params: P) => Promise<Response>,
) {
  return async (req: Request, routeCtx?: { params: Promise<P> }): Promise<Response> => {
    try {
      // Read the header before touching any dependency: requests without a
      // token are rejected without initializing Firebase.
      const header = req.headers.get("authorization") ?? "";
      const match = /^Bearer\s+(.+)$/i.exec(header);
      if (!match) throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
      const deps = await getDeps();

      let actor: Actor;
      try {
        actor = await deps.verifyIdToken(match[1]);
      } catch {
        throw new AppError("UNAUTHENTICATED", "Your session has expired. Sign in again.");
      }

      const params = (routeCtx ? await routeCtx.params : {}) as P;
      return await handler(req, { actor, deps }, params);
    } catch (error) {
      // Let Next.js handle its own control-flow errors (e.g. the prerender
      // bail-out thrown when a handler reads request headers during build).
      unstable_rethrow(error);
      return toResponse(error);
    }
  };
}

/** Parses a JSON body with a Zod schema; malformed JSON becomes a 400. */
export async function readJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new AppError("BAD_REQUEST", "Request body must be valid JSON.");
  }
  return schema.parse(body);
}
