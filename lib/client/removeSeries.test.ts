import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./idb", () => ({ deletePayload: vi.fn(async () => undefined) }));
vi.mock("./recent", () => ({ forgetSeries: vi.fn() }));

import { deletePayload } from "./idb";
import { forgetSeries } from "./recent";
import { removeSeries } from "./removeSeries";

const reply = (status: number) => async () => new Response(status === 204 ? null : "{}", { status });

describe("연재 지우기(v3.6)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("DELETE /api/conversations/[id]를 부르고, 204면 deleted: 페이로드와 목록 항목을 지운다", async () => {
    const fetcher = vi.fn(reply(204));
    expect(await removeSeries("a/b", fetcher)).toBe("deleted");
    expect(fetcher).toHaveBeenCalledWith("/api/conversations/a%2Fb", { method: "DELETE" });
    expect(deletePayload).toHaveBeenCalledWith("a/b");
    expect(forgetSeries).toHaveBeenCalledWith("a/b");
  });

  it("404면 gone: 서버에서 지운 게 아니지만 이 브라우저 목록에서는 뺀다", async () => {
    expect(await removeSeries("x", reply(404))).toBe("gone");
    expect(forgetSeries).toHaveBeenCalledWith("x");
    expect(deletePayload).toHaveBeenCalledWith("x");
  });

  it("401·500·네트워크 오류면 failed이고 목록은 그대로다", async () => {
    for (const fetcher of [reply(401), reply(500), async () => Promise.reject(new Error("offline"))]) {
      expect(await removeSeries("x", fetcher)).toBe("failed");
    }
    expect(forgetSeries).not.toHaveBeenCalled();
    expect(deletePayload).not.toHaveBeenCalled();
  });
});
