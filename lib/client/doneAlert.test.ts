import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { alertState, doneAlert, showDoneAlert, turnOffAlert, turnOnAlert } from "./doneAlert";

const PC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36";
const ANDROID = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1";

function browser(ua: string, permission: NotificationPermission | null, answer: NotificationPermission = "granted") {
  const shown: { title: string; options?: NotificationOptions }[] = [];
  const store = new Map<string, string>();
  const viaWorker = vi.fn((title: string, options?: NotificationOptions) => {
    shown.push({ title, options });
    return Promise.resolve();
  });
  class Fake {
    static permission = permission;
    static requestPermission = vi.fn(async () => (Fake.permission = answer));
    onclick = null;
    constructor(title: string, options?: NotificationOptions) {
      if (ua === ANDROID) throw new TypeError("Illegal constructor");
      shown.push({ title, options });
    }
  }
  vi.stubGlobal("window", { isSecureContext: true, ...(permission === null ? {} : { Notification: Fake }) });
  if (permission !== null) vi.stubGlobal("Notification", Fake);
  vi.stubGlobal("navigator", { userAgent: ua, maxTouchPoints: 0, serviceWorker: { getRegistration: async () => ({ showNotification: viaWorker }) } });
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  return { shown, viaWorker, Fake };
}
afterEach(() => vi.unstubAllGlobals());

describe("doneAlert", () => {
  it("다 됐으면 리포트로, 아니면 대화 홈으로. 이름·대화는 글에 없다", () => {
    expect(doneAlert("abc", "done")).toEqual({ title: "리포트가 다 됐어요", body: "눌러서 바로 읽어 보세요.", url: "/c/abc/report" });
    expect(doneAlert("abc", "partial").url).toBe("/c/abc/report");
    for (const s of ["failed", "refused", "safety"]) expect(doneAlert("abc", s)).toMatchObject({ title: "리포트를 끝내지 못했어요", url: "/c/abc" });
  });
});

describe("켜고 끄기", () => {
  it("알림이 없는 브라우저·iPhone은 unsupported, 막아 두었으면 blocked", () => {
    browser(PC, null);
    expect(alertState()).toBe("unsupported");
    browser(IPHONE, "default");
    expect(alertState()).toBe("unsupported");
    browser(PC, "denied");
    expect(alertState()).toBe("blocked");
  });

  it("켜면 권한을 묻고 on, 끄면 off(권한은 남는다). 권한이 이미 있어도 켜지 않았으면 off", async () => {
    const { Fake } = browser(PC, "default");
    expect(alertState()).toBe("off");
    expect(await turnOnAlert()).toBe("on");
    expect(turnOffAlert()).toBe("off");
    expect(await turnOnAlert()).toBe("on");
    expect(Fake.requestPermission).toHaveBeenCalledTimes(1);
  });

  it("권한 창에서 거절하면 blocked, 닫으면 off", async () => {
    browser(PC, "default", "denied");
    expect(await turnOnAlert()).toBe("blocked");
    browser(PC, "default", "default");
    expect(await turnOnAlert()).toBe("off");
  });
});

describe("showDoneAlert", () => {
  it("켜 두었을 때만 띄운다. PC는 new Notification, 안드로이드는 서비스 워커로", async () => {
    const pc = browser(PC, "granted");
    expect(await showDoneAlert("abc", "done")).toBe(false);
    await turnOnAlert();
    expect(await showDoneAlert("abc", "done")).toBe(true);
    expect(pc.shown).toHaveLength(1);
    expect(pc.viaWorker).not.toHaveBeenCalled();

    const phone = browser(ANDROID, "granted");
    await turnOnAlert();
    expect(await showDoneAlert("abc", "done")).toBe(true);
    expect(phone.viaWorker).toHaveBeenCalledWith("리포트가 다 됐어요", expect.objectContaining({ data: { url: "/c/abc/report" } }));
  });

  it("서비스 워커(public/sw.js): 알림을 누르면 그 대화가 열린 탭으로 가고, 다른 대화의 탭은 두고 새로 연다. /c/ 밖의 주소는 열지 않는다", async () => {
    const source = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
    const click = async (url: string, open: string[]) => {
      const on: Record<string, (event: unknown) => void> = {};
      const went: string[] = [];
      const tabs = open.map((path) => ({ url: `https://a.test${path}`, focus: async () => {}, navigate: async (href: string) => void went.push(`${path} → ${new URL(href).pathname}`) }));
      const self = {
        location: { origin: "https://a.test" },
        addEventListener: (type: string, f: (event: unknown) => void) => void (on[type] = f),
        clients: { matchAll: async () => tabs, openWindow: async (href: string) => void went.push(`새 탭 → ${new URL(href).pathname}`) },
      };
      new Function("self", source)(self);
      let done: Promise<unknown> = Promise.resolve();
      on.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (p: Promise<unknown>) => (done = p) });
      await done;
      return went;
    };
    expect(await click("/c/b/report", ["/c/a/report", "/c/b"])).toEqual(["/c/b → /c/b/report"]);
    expect(await click("/c/b/report", ["/c/bb", "/c/a/report", "/"])).toEqual(["새 탭 → /c/b/report"]);
    expect(await click("https://evil.test/", ["/c/b"])).toEqual([]);
  });
});
