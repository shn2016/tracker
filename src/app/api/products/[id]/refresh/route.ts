import { NextResponse } from "next/server";

import { authorizeApiMutationRequest } from "@/lib/api-auth";
import { getTrackerService } from "@/lib/runtime";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const authorization = authorizeApiMutationRequest(request);
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status });
  }

  try {
    const { id } = await context.params;
    const product = await getTrackerService().refreshProduct(id, "manual");
    return NextResponse.json({ product });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to refresh product." },
      { status: 400 },
    );
  }
}
