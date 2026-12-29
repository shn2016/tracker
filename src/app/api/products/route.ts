import { NextResponse } from "next/server";

import { authorizeApiMutationRequest } from "@/lib/api-auth";
import { getTrackerService } from "@/lib/runtime";
import { parseSiteId } from "@/lib/sites/metadata";
import { parseProductSort } from "@/lib/product-sort";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const products = await getTrackerService().listDashboardProducts({
    site: parseSiteId(searchParams.get("site")),
    query: searchParams.get("q") ?? undefined,
    sort: parseProductSort(searchParams.get("sort")),
  });

  return NextResponse.json({ products });
}

export async function POST(request: Request): Promise<NextResponse> {
  const authorization = authorizeApiMutationRequest(request);
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status });
  }

  try {
    const body = (await request.json()) as {
      url?: unknown;
      targetPrice?: number;
      replaceExisting?: boolean;
    };
    if (typeof body.url !== "string" || !body.url.trim()) {
      throw new Error("Provide the product URL to track.");
    }

    const product = await getTrackerService().addProductByUrl({
      url: body.url,
      targetPrice: body.targetPrice,
      replaceExisting: body.replaceExisting === true,
    });

    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to add product." },
      { status: 400 },
    );
  }
}
