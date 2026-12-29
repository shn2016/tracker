import { NextResponse } from "next/server";

import { authorizeApiMutationRequest } from "@/lib/api-auth";
import { getTrackerService } from "@/lib/runtime";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  const authorization = authorizeApiMutationRequest(request);
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status });
  }

  const result = await getTrackerService().refreshDueProducts();
  return NextResponse.json({
    checked: result.checked,
    failed: result.failed,
    skipped: result.skipped,
    succeeded: result.succeeded,
  });
}
