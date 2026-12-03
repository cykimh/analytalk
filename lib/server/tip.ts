// 후원 카드(v3.6)의 카카오페이 송금 링크. 공개 저장소라 값은 코드에 두지 않고 Vercel env TIP_URL로만 넣는다(바꾸면 재배포).
// 2026-12-02 사용자: 계좌 복사·커피 문구 대신 카카오페이 송금 버튼 하나(카카오톡 더보기 → 스캐너 → 송금코드의 링크).
// https가 아니거나 계정 정보가 든 링크, 너무 긴 링크는 버린다. 없으면 카드를 그리지 않는다
// v3.9(2026-12-03 사용자 "이대로 만들기"): 송금 링크는 PC에서 열면 "카카오페이는 모바일에서 이용 가능해요" 안내만 보여서,
//   PC 화면에는 같은 링크의 QR을 보여 휴대폰으로 찍게 한다. QR은 서버가 그린다(브라우저에 QR 라이브러리를 싣지 않는다)
import "server-only";
import { create } from "qrcode";

export const TIP_URL_MAX = 300;

/** QR 한 장. size는 한 변의 칸 수(여백 없음), path는 칠한 칸을 가로로 이어 붙인 SVG 경로(칸 하나 = 1) */
export interface TipQr {
  size: number;
  path: string;
}

export interface TipSettings {
  url: string;
  qr: TipQr;
}

export function tipQr(url: string): TipQr {
  const { modules } = create(url, { errorCorrectionLevel: "M" });
  const { size } = modules;
  let path = "";
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!modules.get(y, x)) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < size && modules.get(y, x + run)) run++;
      path += `M${x} ${y}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return { size, path };
}

export function tipSettings(env: Record<string, string | undefined> = process.env): TipSettings | null {
  const value = env.TIP_URL?.trim() ?? "";
  if (value === "" || value.length > TIP_URL_MAX) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  const href = url.toString();
  return { url: href, qr: tipQr(href) };
}
