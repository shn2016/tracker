import { NextResponse } from "next/server";

import { getPool } from "@/lib/db/pool";
import { getErrorMessage } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Liveness for the Docker healthcheck: the app is up and can reach Postgres. */
export async function GET(): Promise<NextResponse> {
  try {
    await getPool().query("SELECT 1");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: getErrorMessage(error, "Database unavailable.") },
      { status: 503 },
    );
  }
}
