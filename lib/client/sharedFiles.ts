// 안드로이드 공유 목록으로 받은 카톡 내보내기 파일(v3.19, Web Share Target). 받는 쪽은 서비스 워커(public/sw.js)다:
// 카톡 '텍스트만 보내기' → 공유 목록에서 analytalk → POST /share-target 을 서비스 워커가 가로채 파일을 이 기기의 Cache Storage(SHARE_CACHE)에
// 잠깐 두고 /new?shared=1 로 보낸다. 파일은 서버로 가지 않는다. /new 화면(UploadFlow)이 열리면 takeSharedFiles로 꺼내 읽고 바로 지운다.
// 저장 모양(public/sw.js와 같아야 한다): 키 /share-target/file/<번호>, 헤더 x-name(encodeURIComponent한 파일 이름)·x-at(받은 시각 ms)·content-type
// 서비스 워커가 없어 서버로 간 공유는 app/share-target/route.ts가 본문을 읽지 않고 /new?shared=missing 으로 돌려보낸다

export const SHARE_CACHE = "analytalk-share";
/** 받은 지 이만큼 지난 파일은 읽지 않고 지운다(공유하고 한참 뒤 /new를 열었을 때 옛 파일이 저절로 열리지 않게) */
export const SHARE_TTL_MS = 10 * 60_000;
/** 공유 받기 서비스 워커 주소(범위는 사이트 전체) */
export const SHARE_WORKER_URL = "/sw.js";

/** 받은 파일을 꺼내고 저장소를 지운다. Cache Storage가 없으면(보안 맥락이 아님·옛 브라우저) 빈 목록 */
export async function takeSharedFiles(store: CacheStorage | undefined = globalThis.caches, now = Date.now()): Promise<File[]> {
  if (!store || !(await store.has(SHARE_CACHE))) return [];
  try {
    const cache = await store.open(SHARE_CACHE);
    const found: { index: number; file: File }[] = [];
    for (const request of await cache.keys()) {
      const res = await cache.match(request);
      const index = Number(/\/share-target\/file\/(\d+)$/.exec(new URL(request.url).pathname)?.[1]);
      if (!res || !Number.isInteger(index)) continue;
      const at = Number(res.headers.get("x-at"));
      if (!(now - at >= 0 && now - at <= SHARE_TTL_MS)) continue;
      let name = `shared-${index}.txt`;
      try {
        name = decodeURIComponent(res.headers.get("x-name") ?? name) || name;
      } catch {
        // 깨진 이름이면 기본 이름
      }
      found.push({ index, file: new File([await res.blob()], name, { type: res.headers.get("content-type") ?? "" }) });
    }
    return found.sort((a, b) => a.index - b.index).map((f) => f.file);
  } finally {
    await store.delete(SHARE_CACHE);
  }
}

/** /new?shared=… 값 → 파일을 못 받았을 때 보일 문구(받았으면 null) */
export function sharedProblem(param: string | null, received: number): string | null {
  if (param === null || received > 0) return null;
  if (param === "missing") return "공유한 파일을 이 브라우저가 받지 못했어요. 카톡에서 파일로 저장한 뒤 아래에서 직접 골라 주세요.";
  return "공유한 파일을 열지 못했어요. 아래에서 파일을 직접 골라 주세요.";
}
