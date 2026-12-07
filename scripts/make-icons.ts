// 앱 아이콘 PNG(홈 화면 추가·안드로이드 공유 목록, v3.19)를 만든다: pnpm exec tsx scripts/make-icons.ts → public/icons/icon-{192,512}.png
// 종이 바탕 위 흰 말풍선(잉크 테두리) + 분홍 테이프 한 조각 + 형광펜 위 점 셋. 안드로이드 원형 마스크에 잘리지 않게 가운데 80% 안에 그린다(maskable 겸용).
// 글꼴을 쓰지 않는 도형뿐이라 그대로 다시 만들 수 있다. 색은 app/globals.css의 토큰 값
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement as h, type CSSProperties, type ReactNode } from "react";
import { ImageResponse } from "next/og";

const PAPER = "#f3f1ec";
const SHEET = "#ffffff";
const INK = "#2d2926";
const HL_YELLOW = "#fff3a3";
const TAPE_PINK = "rgba(244, 168, 186, 0.85)";
/** 꼬리 마름모의 가운데: 말풍선 아래 테두리 한가운데(위 136 + 높이 220 - 테두리 16/2) */
const TAIL_X = 220;
const TAIL_Y = 348;

const box = (style: CSSProperties, ...children: ReactNode[]) => h("div", { style: { display: "flex", ...style } }, ...children);

function icon(size: number) {
  const u = size / 512;
  const dot = box({ width: 34 * u, height: 34 * u, borderRadius: 999, background: INK });
  return box(
    { width: size, height: size, background: PAPER, alignItems: "center", justifyContent: "center", position: "relative" },
    box(
      {
        position: "absolute",
        left: 106 * u,
        top: 136 * u,
        width: 300 * u,
        height: 220 * u,
        background: SHEET,
        border: `${16 * u}px solid ${INK}`,
        borderRadius: 64 * u,
        alignItems: "center",
        justifyContent: "center",
      },
      box(
        { background: HL_YELLOW, borderRadius: 12 * u, padding: `${18 * u}px ${26 * u}px`, gap: 22 * u, alignItems: "center" },
        dot,
        dot,
        dot,
      ),
    ),
    // 말풍선 꼬리: 잉크 정사각형 위에 흰 정사각형(테두리 두께만큼 작게)을 겹쳐 45° 돌리고, 가운데를 말풍선 아래 테두리에 맞춘다.
    // 흰 마름모가 아래 테두리를 끊어 한 몸처럼 이어지고, 말풍선 안쪽(테두리 위 340까지)에 올라온 위쪽 절반은 흰 상자로 덮는다
    box({ position: "absolute", left: (TAIL_X - 40) * u, top: (TAIL_Y - 40) * u, width: 80 * u, height: 80 * u, background: INK, transform: "rotate(45deg)" }),
    box({ position: "absolute", left: (TAIL_X - 24) * u, top: (TAIL_Y - 24) * u, width: 48 * u, height: 48 * u, background: SHEET, transform: "rotate(45deg)" }),
    box({ position: "absolute", left: (TAIL_X - 50) * u, top: (TAIL_Y - 60) * u, width: 100 * u, height: (340 - (TAIL_Y - 60)) * u, background: SHEET }),
    // 테이프 한 조각(말풍선 위 가운데, 살짝 기울임)
    box({ position: "absolute", left: 196 * u, top: 112 * u, width: 120 * u, height: 44 * u, background: TAPE_PINK, transform: "rotate(-4deg)" }),
  );
}

async function main() {
  const dir = join(process.cwd(), "public/icons");
  mkdirSync(dir, { recursive: true });
  for (const size of [192, 512]) {
    const res = new ImageResponse(icon(size), { width: size, height: size });
    writeFileSync(join(dir, `icon-${size}.png`), Buffer.from(await res.arrayBuffer()));
    console.log(`public/icons/icon-${size}.png`);
  }
}

void main();
