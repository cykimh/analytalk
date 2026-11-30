// 공유 미리보기 카드 그림(1200×630 PNG, v3.3). 스크랩북 모양: 종이 바탕, 기울어진 흰 카드, 테이프, 형광펜 제목, 폴라로이드 세 장, 케미 온도 동그라미.
// 글자는 저장소의 Pretendard(lib/og/fonts의 woff 서브셋)를 서버에서 읽어 넣는다(satori는 woff2를 못 읽는다). 외부 글꼴·이미지 주소는 쓰지 않는다.
// 이름은 그리지 않는다(OgFacts에 이름이 없다)
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { OgFacts } from "./facts";

export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_CONTENT_TYPE = "image/png";

/** 공유를 끄면 곧 사라지게 짧게. 카톡 같은 곳은 자기 쪽에도 캐시한다 */
export const OG_CACHE_CONTROL = "public, max-age=300, s-maxage=300";

// 저장소 안의 사본(lib/og/fonts, SIL OFL 1.1 — LICENSE.txt 같이). node_modules의 심볼릭 링크는 배포 묶음에 안 들어갈 수 있다
const FONT_DIR = join(process.cwd(), "lib/og/fonts");

let fonts: Promise<[Buffer, Buffer]> | undefined;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(join(FONT_DIR, "Pretendard-Regular.subset.woff")),
    readFile(join(FONT_DIR, "Pretendard-Bold.subset.woff")),
  ]);
  return fonts;
}

const INK = "#2d2926";
const INK_SOFT = "#6a5f55";
const ko = (n: number) => n.toLocaleString("ko-KR");

function Polaroid({ value, unit, caption, bg, rotate }: { value: string; unit: string; caption: string; bg: string; rotate: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: 214,
        background: "#ffffff",
        padding: 10,
        paddingBottom: 0,
        boxShadow: "0 6px 14px rgba(70,50,30,0.22)",
        transform: `rotate(${rotate}deg)`,
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", height: 130, background: bg, paddingTop: 44 }}>
        <span style={{ fontSize: value.length > 7 ? 34 : value.length > 5 ? 42 : 54, fontWeight: 700, color: INK }}>{value}</span>
        <span style={{ fontSize: 28, fontWeight: 700, color: INK, marginLeft: 3 }}>{unit}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: 58, fontSize: 24, fontWeight: 700, color: INK }}>{caption}</div>
    </div>
  );
}

export async function ogImage(facts: OgFacts): Promise<ImageResponse> {
  const [regular, bold] = await loadFonts();
  const polaroids = [
    { value: ko(facts.total), unit: "개", caption: "주고받은 메시지", bg: "#fff1b8", rotate: -2 },
    ...(facts.days !== null ? [{ value: ko(facts.days), unit: "일", caption: "함께한 날", bg: "#d4f0e4", rotate: 1.5 }] : []),
    ...(facts.busiest !== null ? [{ value: ko(facts.busiest), unit: "개", caption: "가장 뜨거웠던 날", bg: "#ffdde3", rotate: -1 }] : []),
  ];
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#f3f1ec", fontFamily: "Pretendard", color: INK, position: "relative" }}>
        <div
          style={{
            display: "flex",
            position: "absolute",
            left: 56,
            top: 50,
            width: 1088,
            height: 536,
            background: "#ffffff",
            borderRadius: 6,
            boxShadow: "0 10px 24px rgba(70,50,30,0.22)",
            transform: "rotate(-0.8deg)",
          }}
        />
        {/* 마스킹 테이프(표지 카드에만) */}
        <div style={{ display: "flex", position: "absolute", left: 480, top: 26, width: 190, height: 44, background: "rgba(244,168,186,0.7)", transform: "rotate(-3deg)" }} />
        <div style={{ display: "flex", position: "absolute", left: 96, top: 92, width: 1008, height: 460, justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: facts.chemistry !== null ? 700 : 1008 }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 26, color: INK_SOFT }}>analytalk · AI 생성, 재미·참고용</div>
              <div style={{ display: "flex", marginTop: 14 }}>
                <span
                  style={{
                    fontSize: 80,
                    fontWeight: 700,
                    letterSpacing: -2,
                    lineHeight: 1.1,
                    backgroundImage: "linear-gradient(to bottom, rgba(255,243,163,0) 52%, #fff3a3 52%, #fff3a3 94%, rgba(255,243,163,0) 94%)",
                    padding: "0 8px",
                    marginLeft: -8,
                  }}
                >
                  {facts.series}
                </span>
              </div>
              <div style={{ display: "flex", marginTop: 22 }}>
                <span style={{ fontSize: 30, fontWeight: 700, background: "#ebe2f8", padding: "6px 22px", borderRadius: 999 }}>{facts.tone}</span>
              </div>
            </div>
            <div style={{ display: "flex", gap: 22, paddingBottom: 6 }}>
              {polaroids.map((p) => (
                <Polaroid key={p.caption} {...p} />
              ))}
            </div>
          </div>
          {facts.chemistry !== null && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 280 }}>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 250,
                  height: 250,
                  borderRadius: 999,
                  background: "#ffdde3",
                  border: "5px solid #2d2926",
                }}
              >
                <span style={{ fontSize: 28, fontWeight: 700 }}>케미 온도</span>
                <span style={{ fontSize: 100, fontWeight: 700, lineHeight: 1.05 }}>{facts.chemistry}°</span>
              </div>
            </div>
          )}
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Pretendard", data: regular, weight: 400, style: "normal" },
        { name: "Pretendard", data: bold, weight: 700, style: "normal" },
      ],
      headers: { "Cache-Control": OG_CACHE_CONTROL },
    },
  );
}
