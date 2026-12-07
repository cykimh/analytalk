import { describe, expect, it } from "vitest";
import { SHARE_CACHE, SHARE_TTL_MS, sharedProblem, takeSharedFiles } from "./sharedFiles";

/** Cache Storage 흉내: 이름 → (주소 → 응답) */
function fakeStore() {
  const caches = new Map<string, Map<string, Response>>();
  const store = {
    has: async (name: string) => caches.has(name),
    delete: async (name: string) => caches.delete(name),
    open: async (name: string) => {
      const entries = caches.get(name) ?? new Map<string, Response>();
      caches.set(name, entries);
      return {
        keys: async () => [...entries.keys()].map((url) => new Request(url)),
        match: async (req: Request) => entries.get(req.url)?.clone(),
        put: async (url: string, res: Response) => void entries.set(new URL(url, "https://app.test").href, res),
      };
    },
  };
  return { store: store as unknown as CacheStorage, caches };
}

/** public/sw.js가 넣는 모양 그대로 */
async function put(store: CacheStorage, index: number, name: string, text: string, at: number, type = "text/plain") {
  const cache = (await store.open(SHARE_CACHE)) as unknown as { put: (url: string, res: Response) => Promise<void> };
  await cache.put(`/share-target/file/${index}`, new Response(text, { headers: { "x-name": encodeURIComponent(name), "x-at": String(at), "content-type": type } }));
}

describe("takeSharedFiles", () => {
  const now = 1_700_000_000_000;

  it("서비스 워커가 둔 파일을 번호 순서대로 이름·종류와 함께 꺼내고, 저장소를 지운다", async () => {
    const { store, caches } = fakeStore();
    await put(store, 1, "KakaoTalkChats (2).txt", "둘째", now - 1000);
    await put(store, 0, "KakaoTalkChats.txt", "첫째", now - 1000);
    const files = await takeSharedFiles(store, now);
    expect(files.map((f) => f.name)).toEqual(["KakaoTalkChats.txt", "KakaoTalkChats (2).txt"]);
    expect(await files[0].text()).toBe("첫째");
    expect(files[0].type).toBe("text/plain");
    expect(caches.has(SHARE_CACHE)).toBe(false);
  });

  it(`받은 지 ${SHARE_TTL_MS / 60_000}분이 지난 파일은 꺼내지 않고 같이 지운다`, async () => {
    const { store, caches } = fakeStore();
    await put(store, 0, "old.txt", "옛 파일", now - SHARE_TTL_MS - 1);
    expect(await takeSharedFiles(store, now)).toEqual([]);
    expect(caches.has(SHARE_CACHE)).toBe(false);
  });

  it("저장소가 없거나 비었으면 빈 목록", async () => {
    expect(await takeSharedFiles(undefined, now)).toEqual([]);
    expect(await takeSharedFiles(fakeStore().store, now)).toEqual([]);
  });

  it("깨진 이름은 기본 이름으로 바꾼다", async () => {
    const { store } = fakeStore();
    const cache = (await store.open(SHARE_CACHE)) as unknown as { put: (url: string, res: Response) => Promise<void> };
    await cache.put("/share-target/file/0", new Response("x", { headers: { "x-name": "%E0%A4%A", "x-at": String(now) } }));
    expect((await takeSharedFiles(store, now)).map((f) => f.name)).toEqual(["shared-0.txt"]);
  });
});

describe("sharedProblem", () => {
  it("공유로 온 게 아니거나 파일을 받았으면 문구가 없다", () => {
    expect(sharedProblem(null, 0)).toBeNull();
    expect(sharedProblem("1", 2)).toBeNull();
  });

  it("서버로 간 공유(missing)는 파일로 저장해 직접 고르라고, 그 밖의 실패는 직접 고르라고 한다", () => {
    expect(sharedProblem("missing", 0)).toMatch(/받지 못했어요/);
    for (const p of ["1", "failed", "empty"]) expect(sharedProblem(p, 0)).toMatch(/열지 못했어요/);
  });
});
