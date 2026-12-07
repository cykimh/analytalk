// 접속한 기기 판별(v3.19): 내보내기 안내를 그 기기 탭부터 보이고, 안드로이드에서만 공유 받기 서비스 워커를 등록한다. DOM 없이 서버·브라우저 공용.

export type GuideOs = "android" | "ios" | "windows" | "mac";

/**
 * user agent로 안내 탭을 고른다. iPadOS는 데스크톱 사파리처럼 "Macintosh"라고 알리므로 터치 점이 둘 이상이면 iPhone 안내를 보인다.
 * 모르는 기기는 안드로이드(카톡을 가장 많이 쓰는 휴대폰)
 */
export function guideOs(ua: string, maxTouchPoints = 0): GuideOs {
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  if (/macintosh|mac os x/i.test(ua)) return maxTouchPoints > 1 ? "ios" : "mac";
  if (/windows/i.test(ua)) return "windows";
  return "android";
}

export const isAndroid = (ua: string): boolean => /android/i.test(ua);
