// analytalk 서비스 워커(v3.19): 안드로이드 공유 목록(Web Share Target, app/manifest.ts의 share_target)으로 받은 카톡 내보내기 파일을
// 이 브라우저 안에서 받아 /new로 넘긴다. 파일은 서버로 보내지 않는다: POST /share-target 을 여기서 가로채 이 기기의 Cache Storage에 잠깐 두고
// /new?shared=1 로 보낸다(303). /new 화면이 꺼내 읽고 바로 지운다(lib/client/sharedFiles.ts의 takeSharedFiles — 저장 모양을 그쪽과 같이 고친다).
// v4.0: 리포트 완성 알림(lib/client/doneAlert.ts)을 누르면 그 대화가 열린 탭으로 가고, 없으면 새로 연다.
// 그 밖의 요청은 건드리지 않는다(오프라인 캐시 없음). 안드로이드에서만 등록한다(components/ShareWorker.tsx)
const SHARE_CACHE = "analytalk-share";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.origin !== self.location.origin || url.pathname !== "/share-target") return;
  event.respondWith(receive(event.request));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data?.url;
  if (typeof path === "string" && path.startsWith("/c/")) event.waitUntil(openPage(new URL(path, self.location.origin).href));
});

async function openPage(href) {
  const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  // 다른 대화를 보던 탭은 건드리지 않는다. 주소는 /c/<id>/report 또는 /c/<id>
  const home = new URL(href).pathname.split("/").slice(0, 3).join("/");
  const tab = tabs.find((t) => `${new URL(t.url).pathname}/`.startsWith(`${home}/`));
  try {
    if (tab) {
      await tab.focus();
      return await tab.navigate(href);
    }
  } catch {
    // 이 서비스 워커가 맡지 않은 탭은 옮길 수 없다. 새로 연다
  }
  return self.clients.openWindow(href);
}

const to = (shared) => Response.redirect(new URL(`/new?shared=${shared}`, self.location.origin).href, 303);

async function receive(request) {
  try {
    const form = await request.formData();
    const files = form.getAll("files").filter((f) => typeof f === "object" && f !== null && f.size > 0);
    // 파일 대신 글로 공유한 경우(앱에 따라) 글을 파일 하나로 받는다
    const text = form.get("text");
    if (files.length === 0 && typeof text === "string" && text.trim() !== "") {
      files.push(new File([text], "KakaoTalkChats.txt", { type: "text/plain" }));
    }
    await caches.delete(SHARE_CACHE);
    if (files.length === 0) return to("empty");
    const cache = await caches.open(SHARE_CACHE);
    const at = String(Date.now());
    await Promise.all(
      files.map((file, i) =>
        cache.put(
          `/share-target/file/${i}`,
          new Response(file, {
            headers: {
              "x-name": encodeURIComponent(file.name || `shared-${i}.txt`),
              "x-at": at,
              "content-type": file.type || "application/octet-stream",
            },
          }),
        ),
      ),
    );
    return to("1");
  } catch {
    return to("failed");
  }
}
