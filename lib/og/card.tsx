// 공유 미리보기 카드 그림(1200×630 PNG, v3.3). 스크랩북 모양: 종이 바탕, 기울어진 흰 카드, 테이프, 형광펜 제목, 폴라로이드 세 장, 케미 온도 동그라미.
// 글자는 저장소의 Pretendard(lib/og/fonts의 woff 서브셋)를 서버에서 읽어 넣는다(satori는 woff2를 못 읽는다). 외부 글꼴·이미지 주소는 쓰지 않는다.
// 이름은 그리지 않는다(OgFacts에 이름이 없다)
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { OgFacts, RecapOgFacts } from "./facts";

export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_CONTENT_TYPE = "image/png";

/** 공유를 끄면 곧 사라지게 짧게. 카톡 같은 곳은 자기 쪽에도 캐시한다 */
export const OG_CACHE_CONTROL = "public, max-age=300, s-maxage=300";

// 저장소 안의 사본(lib/og/fonts, SIL OFL 1.1 — LICENSE.txt 같이). node_modules의 심볼릭 링크는 배포 묶음에 안 들어갈 수 있다
const FONT_DIR = join(process.cwd(), "lib/og/fonts");

let fonts: Promise<[Buffer, Buffer, Buffer]> | undefined;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(join(FONT_DIR, "Pretendard-Regular.subset.woff")),
    readFile(join(FONT_DIR, "Pretendard-Bold.subset.woff")),
    readFile(join(FONT_DIR, "Pretendard-Black.subset.woff")),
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

interface CardSpec {
  /** 맨 위 작은 줄 */
  kicker: string;
  /** 형광펜 제목 */
  title: string;
  /** 제목 아래 칩 */
  chip: string;
  polaroids: { value: string; unit: string; caption: string }[];
  /** 오른쪽 동그라미. 없으면 왼쪽이 끝까지 넓어진다 */
  badge: { label: string; value: string } | null;
}

const POLAROID_LOOK = [
  { bg: "#fff1b8", rotate: -2 },
  { bg: "#d4f0e4", rotate: 1.5 },
  { bg: "#ffdde3", rotate: -1 },
] as const;

export function ogImage(facts: OgFacts): Promise<ImageResponse> {
  return scrapImage({
    kicker: "analytalk · AI 생성, 재미·참고용",
    title: facts.series,
    chip: facts.tone,
    polaroids: [
      { value: ko(facts.total), unit: "개", caption: "주고받은 메시지" },
      ...(facts.days !== null ? [{ value: ko(facts.days), unit: "일", caption: "함께한 날" }] : []),
      ...(facts.busiest !== null ? [{ value: ko(facts.busiest), unit: "개", caption: "가장 뜨거웠던 날" }] : []),
    ],
    badge: facts.chemistry === null ? null : { label: "케미 온도", value: `${facts.chemistry}°` },
  });
}

const RECAP_YEAR_COLORS = ["#5b8cff", "#22d3a6", "#ffd84d", "#ff5fa2"] as const;
const RECAP_BUBBLES = [
  { text: "ㅋㅋㅋㅋㅋ", bg: "#5b8cff", right: 56, top: 48, rotate: 5, radius: "40px 40px 10px 40px" },
  { text: "수다왕은 누구?", bg: "#ff5fa2", right: 118, top: 176, rotate: -4, radius: "40px 40px 40px 10px" },
  { text: "ㅇㅇ ㄱㄱ", bg: "#ffd84d", right: 300, top: 306, rotate: 4, radius: "40px 40px 10px 40px" },
] as const;

/** 연말결산(v4.1): 넘겨 보는 결산의 표지와 같은 모습. 어두운 잉크 바탕, 해마다 색이 다른 숫자, 말풍선, 아래에 숫자 넷. 이름은 없다 */
export async function recapOgImage(facts: RecapOgFacts): Promise<ImageResponse> {
  const [, bold, black] = await loadFonts();
  const [year, ...rest] = facts.title.split(" ");
  const cells = [
    ["올해 메시지", `${ko(facts.total)}개`],
    ["떠든 날", `${ko(facts.activeDays)}일`],
    ["최장 연속", `${ko(facts.streak)}일`],
    ["시끄러운 달", `${facts.topMonth}월`],
  ];
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: "44px 64px 48px", background: "#0b1020", color: "#ffffff", fontFamily: "Pretendard", position: "relative" }}>
        {RECAP_BUBBLES.map((b) => (
          <div
            key={b.text}
            style={{ display: "flex", position: "absolute", right: b.right, top: b.top, padding: "12px 34px 16px", background: b.bg, borderRadius: b.radius, color: "#0b1020", fontSize: 46, fontWeight: 900, transform: `rotate(${b.rotate}deg)` }}
          >
            {b.text}
          </div>
        ))}
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 250, fontWeight: 900, lineHeight: 1, letterSpacing: -8 }}>
            {[...year].map((d, i) => (
              <span key={i} style={{ color: RECAP_YEAR_COLORS[i % RECAP_YEAR_COLORS.length] }}>
                {d}
              </span>
            ))}
          </div>
          <div style={{ display: "flex", marginTop: 6, fontSize: 80, fontWeight: 900, letterSpacing: -2 }}>{rest.join(" ")}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "20px 34px 24px", background: "#f6f4ee", borderRadius: 32, color: "#0b1020" }}>
          {cells.map(([label, value]) => (
            <div key={label} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 26, fontWeight: 700, color: "#4d5470" }}>{label}</span>
              <span style={{ fontSize: value.length > 8 ? 42 : 52, fontWeight: 900, letterSpacing: -1 }}>{value}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Pretendard", data: bold, weight: 700, style: "normal" },
        { name: "Pretendard", data: black, weight: 900, style: "normal" },
      ],
      headers: { "Cache-Control": OG_CACHE_CONTROL },
    },
  );
}

async function scrapImage(card: CardSpec): Promise<ImageResponse> {
  const [regular, bold] = await loadFonts();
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
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: card.badge ? 700 : 1008 }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 26, color: INK_SOFT }}>{card.kicker}</div>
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
                  {card.title}
                </span>
              </div>
              <div style={{ display: "flex", marginTop: 22 }}>
                <span style={{ fontSize: 30, fontWeight: 700, background: "#ebe2f8", padding: "6px 22px", borderRadius: 999 }}>{card.chip}</span>
              </div>
            </div>
            <div style={{ display: "flex", gap: 22, paddingBottom: 6 }}>
              {card.polaroids.map((p, i) => (
                <Polaroid key={p.caption} {...p} {...POLAROID_LOOK[i % POLAROID_LOOK.length]} />
              ))}
            </div>
          </div>
          {card.badge && (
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
                <span style={{ fontSize: 28, fontWeight: 700 }}>{card.badge.label}</span>
                <span style={{ fontSize: 100, fontWeight: 700, lineHeight: 1.05 }}>{card.badge.value}</span>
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
