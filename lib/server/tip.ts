// 처음 화면 후원 카드(v3.6)의 카카오페이 송금 링크. 공개 저장소라 값은 코드에 두지 않고 Vercel env TIP_URL로만 넣는다(바꾸면 재배포).
// 2026-12-02 사용자: 계좌 복사·커피 문구 대신 카카오페이 송금 버튼 하나(카카오톡 더보기 → 스캐너 → 송금코드의 링크).
// https가 아니거나 계정 정보가 든 링크, 너무 긴 링크는 버린다. 없으면 카드를 그리지 않는다
import "server-only";

export const TIP_URL_MAX = 300;

export interface TipSettings {
  url: string;
}

export function tipSettings(env: Record<string, string | undefined> = process.env): TipSettings | null {
  const value = env.TIP_URL?.trim() ?? "";
  if (value === "" || value.length > TIP_URL_MAX) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "" ? { url: url.toString() } : null;
  } catch {
    return null;
  }
}
