import { describe, expect, it } from "vitest";
import { guideOs, isAndroid } from "./device";

const UA = {
  galaxy: "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsungInternet: "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  ipadDesktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("guideOs", () => {
  it.each([
    ["galaxy", 5, "android"],
    ["samsungInternet", 5, "android"],
    ["iphone", 5, "ios"],
    ["ipadDesktop", 5, "ios"],
    ["ipadDesktop", 0, "mac"],
    ["windows", 0, "windows"],
    ["linux", 0, "android"],
  ] as const)("%s (터치 %i) → %s", (key, touch, os) => {
    expect(guideOs(UA[key], touch)).toBe(os);
  });
});

describe("isAndroid", () => {
  it("안드로이드만 참이다(공유 받기 서비스 워커는 안드로이드에서만 등록한다)", () => {
    expect(isAndroid(UA.galaxy)).toBe(true);
    expect(isAndroid(UA.samsungInternet)).toBe(true);
    expect(isAndroid(UA.iphone)).toBe(false);
    expect(isAndroid(UA.windows)).toBe(false);
  });
});
