import { afterEach, describe, expect, it, vi } from "vitest";
import { deliver, shareAgain } from "./captureImage";

const blob = new Blob(["x"], { type: "image/png" });

function phone(share: () => Promise<void>) {
  const clicks: string[] = [];
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("navigator", { canShare: () => true, share });
  vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
  vi.stubGlobal("document", {
    createElement: () => ({ click: () => clicks.push("download"), remove() {} }),
    body: { append() {} },
  });
  return clicks;
}
const err = (name: string) => new DOMException("x", name);

afterEach(() => vi.unstubAllGlobals());

describe("deliver(리뷰 M1)", () => {
  it("공유가 되면 shared", async () => {
    const clicks = phone(() => Promise.resolve());
    expect(await deliver(blob, "a.png")).toBe("shared");
    expect(clicks).toEqual([]);
  });

  it("사용자 동작이 끝나 NotAllowedError가 나면 몰래 내려받지 않고 needs_tap", async () => {
    const clicks = phone(() => Promise.reject(err("NotAllowedError")));
    expect(await deliver(blob, "a.png")).toBe("needs_tap");
    expect(clicks).toEqual([]);
  });

  it("공유 시트를 닫으면 cancelled, 그 밖의 실패는 내려받기", async () => {
    let clicks = phone(() => Promise.reject(err("AbortError")));
    expect(await deliver(blob, "a.png")).toBe("cancelled");
    expect(clicks).toEqual([]);
    clicks = phone(() => Promise.reject(err("DataError")));
    expect(await deliver(blob, "a.png")).toBe("downloaded");
    expect(clicks).toEqual(["download"]);
  });

  it("PC(손가락 기기가 아님)는 내려받기", async () => {
    const clicks = phone(() => Promise.resolve());
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(await deliver(blob, "a.png")).toBe("downloaded");
    expect(clicks).toEqual(["download"]);
  });
});

describe("shareAgain([공유하기] 탭)", () => {
  it("탭에서 바로 share를 부르고, 또 막히면 내려받기로 마무리한다", async () => {
    let clicks = phone(() => Promise.resolve());
    expect(await shareAgain(blob, "a.png")).toBe("shared");
    clicks = phone(() => Promise.reject(err("NotAllowedError")));
    expect(await shareAgain(blob, "a.png")).toBe("downloaded");
    expect(clicks).toEqual(["download"]);
  });
});
