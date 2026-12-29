import { beforeEach, describe, expect, it, vi } from "vitest";

const pool = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock("@/lib/db/pool", () => ({ getPool: () => pool }));

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("is healthy when Postgres answers", async () => {
    const { GET } = await import("@/app/api/health/route");
    pool.query.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(pool.query).toHaveBeenCalledWith("SELECT 1");
  });

  it("is unavailable when Postgres can't be reached", async () => {
    const { GET } = await import("@/app/api/health/route");
    pool.query.mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:5432"));

    const response = await GET();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: "connect ECONNREFUSED 127.0.0.1:5432",
    });
  });
});
