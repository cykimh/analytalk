// 웹 앱 매니페스트(v3.19): 안드로이드에서 홈 화면에 추가하면 카톡 공유 목록에 analytalk가 뜬다(share_target).
// 공유한 파일은 서비스 워커(public/sw.js)가 이 브라우저 안에서 받아 /new로 넘긴다(서버로 가지 않는다). 아이콘은 scripts/make-icons.ts가 만든다
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "analytalk",
    short_name: "analytalk",
    description: "카톡 대화 내보내기 파일로 우리 방 리포트를 만들어요",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3f1ec",
    theme_color: "#f3f1ec",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: {
      action: "/share-target",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        text: "text",
        files: [{ name: "files", accept: ["text/plain", ".txt", "text/csv", ".csv", "application/zip", ".zip"] }],
      },
    },
  };
}
