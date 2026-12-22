import { getDeps } from "@/server/context";

/**
 * GET /api/health: deployment check. Reports which server settings are present
 * (never their values) and whether Firebase Admin initializes.
 */
export async function GET() {
  const config = {
    FIREBASE_PROJECT_ID: Boolean(process.env.FIREBASE_PROJECT_ID),
    FIREBASE_CLIENT_EMAIL: Boolean(process.env.FIREBASE_CLIENT_EMAIL),
    FIREBASE_PRIVATE_KEY: Boolean(process.env.FIREBASE_PRIVATE_KEY),
  };
  try {
    await getDeps();
    return Response.json({ ok: true, config });
  } catch (error) {
    const e = error as { name?: string; code?: string; message?: string };
    return Response.json(
      {
        ok: false,
        config,
        error: { name: e?.name ?? "Error", code: e?.code ?? null, message: String(e?.message ?? "").slice(0, 300) },
      },
      { status: 503 },
    );
  }
}
