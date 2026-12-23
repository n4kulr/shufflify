import { beforeEach, describe, expect, it, vi } from "vitest";

const getSessionUser = vi.fn();
const clearSession = vi.fn();
const runAndRecord = vi.fn();
const kept: Promise<unknown>[] = [];

vi.mock("@/lib/db", () => ({ setUserTz: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser, clearSession }));
vi.mock("@/lib/shuffler", () => ({ runAndRecord, runInPlaceAndRecord: vi.fn() }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (work: () => Promise<unknown>) => kept.push(work()),
}));

const { POST } = await import("./route");

const post = (accept?: string) =>
  POST(
    new Request("http://localhost/api/shuffle", {
      method: "POST",
      headers: { ...(accept && { Accept: accept }) },
      body: JSON.stringify({ playlistId: "srcPlaylist0000000000", playlistName: "Src" }),
    }) as Parameters<typeof POST>[0],
  );
const NDJSON = "application/x-ndjson";
const lines = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l));

beforeEach(() => {
  kept.length = 0;
  getSessionUser.mockResolvedValue({ id: "u1", tz: null });
  runAndRecord.mockImplementation(async ({ onProgress }) => {
    for (const f of [0.1, 0.1, 0.5]) onProgress?.(f);
    return { ok: true, result: { trackCount: 3 } };
  });
});

describe("POST /api/shuffle", () => {
  it("answers in plain JSON unless asked to stream", async () => {
    const res = await post();
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ trackCount: 3 });
  });

  it("streams progress, then the result", async () => {
    expect(await lines(await post(NDJSON))).toEqual([{ progress: 0 }, { progress: 0.1 }, { progress: 0.5 }, { result: { trackCount: 3 } }]);
  });

  it("streams a failure as its last line", async () => {
    runAndRecord.mockResolvedValue({ ok: false, error: "nope" });
    expect((await lines(await post(NDJSON))).at(-1)).toEqual({ error: "nope" });
  });

  it("carries on to the end when the tab is closed", async () => {
    let finished = false;
    let carryOn!: () => void;
    const gate = new Promise<void>((r) => (carryOn = r));
    runAndRecord.mockImplementation(async ({ onProgress }) => {
      await gate;
      onProgress(0.5);
      finished = true;
      return { ok: true, result: {} };
    });
    const res = await post(NDJSON);
    await res.body!.cancel();
    carryOn();
    await Promise.all(kept);
    expect(kept).toHaveLength(1);
    expect(finished).toBe(true);
  });

  it("logs out with a real 401, before any streaming", async () => {
    getSessionUser.mockResolvedValue(null);
    const res = await post(NDJSON);
    expect(res.status).toBe(401);
    expect(clearSession).toHaveBeenCalled();
  });
});
