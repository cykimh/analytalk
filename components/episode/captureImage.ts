// 리포트 카드를 PNG로 만든다(v3.3 R5). 모두 브라우저 안에서 그리고 어디로도 보내지 않는다(html-to-image는 DOM → SVG(foreignObject) → canvas).
// 글꼴은 페이지의 @font-face(같은 출처 /_next/static/media)를 읽어 data: 주소로 SVG에 넣는다 → CSP는 img-src data:, font-src data:가 필요하다(proxy.ts).
// 표지는 표지 카드 + 폴라로이드 + 하이라이트 줄이 화면에서는 따로 놓여 있어서, 복제해 한 장짜리 임시 판(종이 바탕)에 쌓아 그린다.
// 사람은 그 사람 섹션 카드 하나(페르소나 카드 포함)를 그린다. 기운 모양(transform)은 카드 모서리가 잘리지 않게 바깥 카드만 편다
import { toBlob } from "html-to-image";

const PAPER = "#f3f1ec";
/** 표지 임시 판의 안쪽 폭(휴대폰 리포트 폭과 같은 글자 크기·줄바꿈) */
const COVER_WIDTH = 430;
const PIXEL_RATIO = 2;

const root = () => document.getElementById("report-capture");

/** 리포트 안에서 data-capture 표지 조각을 찾는다 */
function coverParts(): HTMLElement[] {
  const r = root();
  if (!r) return [];
  return ["cover-card", "cover-snapshot", "cover-highlights"]
    .map((key) => r.querySelector<HTMLElement>(`[data-capture="${key}"]`))
    .filter((el): el is HTMLElement => el !== null && el.childElementCount > 0);
}

export function personCard(n: number): HTMLElement | null {
  return root()?.querySelector<HTMLElement>(`[data-capture-person="${n}"]`) ?? null;
}

/** 복제본의 id를 지워 문서 안 id가 겹치지 않게 한다 */
function stripIds(el: HTMLElement) {
  el.removeAttribute("id");
  for (const child of el.querySelectorAll("[id]")) child.removeAttribute("id");
}

/**
 * 그림에 맞게 복제본을 다듬는다(v3.4): 화면에서만 뜻이 있는 표시(data-capture-skip, 이름 칩의 ↓)를 빼고,
 * 크레파스 막대(.crayon)의 결 무늬는 지운다. 결 무늬 data: SVG 안의 url(#n)을 html-to-image가 주소로 풀려다 실패해 막대가 까맣게 칠해진다
 */
function prepareForImage(el: HTMLElement) {
  for (const node of el.querySelectorAll("[data-capture-skip]")) node.remove();
  for (const bar of el.querySelectorAll<HTMLElement>(".crayon")) bar.style.backgroundImage = "none";
}

/** 임시 판은 한 칸짜리라 PC 두 칸 배치용 칸·줄 지정(lg:col-span-2 등)을 떼야 칸이 늘어나지 않는다 */
function dropGridPlacement(el: HTMLElement) {
  for (const node of [el, ...el.querySelectorAll<HTMLElement>("[class]")]) {
    for (const c of [...node.classList]) if (/^lg:(?:col|row)-|^lg:\[grid-row/.test(c)) node.classList.remove(c);
  }
}

/**
 * 페이지의 Pretendard @font-face를 읽어 글꼴 파일을 data: 주소로 바꾼 CSS. 한 번만 만든다.
 * (html-to-image가 직접 찾게 두면 주소를 풀려고 <base>를 만들어 CSP base-uri 'none' 위반이 콘솔에 남는다. 같은 출처 파일만 받는다)
 */
let fontCss: Promise<string> | undefined;
function embeddedFontCss(): Promise<string> {
  fontCss ??= (async () => {
    const out: string[] = [];
    for (const sheet of [...document.styleSheets]) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue; // 다른 출처 스타일시트(없을 것)
      }
      for (const rule of [...rules]) {
        if (!(rule instanceof CSSFontFaceRule) || !/pretendard/i.test(rule.style.getPropertyValue("font-family"))) continue;
        const src = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue("src"));
        if (!src) continue;
        const url = new URL(src[1], sheet.href ?? location.href);
        if (url.origin !== location.origin) continue;
        const blob = await (await fetch(url)).blob();
        const data = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(r.error);
          r.readAsDataURL(blob);
        });
        out.push(
          `@font-face{font-family:${rule.style.getPropertyValue("font-family")};font-weight:${rule.style.getPropertyValue("font-weight") || "400"};font-style:normal;src:url(${data})}`,
        );
      }
    }
    return out.join("\n");
  })().catch((e) => {
    fontCss = undefined;
    throw e;
  });
  return fontCss;
}

const isSafari = () => /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);

async function render(node: HTMLElement, style?: Partial<CSSStyleDeclaration>, pixelRatio = PIXEL_RATIO): Promise<Blob> {
  const options = { fontEmbedCSS: await embeddedFontCss(), pixelRatio, backgroundColor: PAPER, style: style as Record<string, string> | undefined };
  // Safari는 처음 한 번은 글꼴이 안 들어간 그림이 나온다(알려진 문제). 버리는 한 번을 먼저 그린다
  if (isSafari()) await toBlob(node, options).catch(() => null);
  const blob = await toBlob(node, options);
  if (!blob) throw new Error("empty image");
  return blob;
}

export async function renderPerson(n: number): Promise<Blob> {
  const el = personCard(n);
  if (!el) throw new Error("card not found");
  // 감싸는 판에 넣어 사방에 여백을 준다(카드 그림자·기울기가 잘리지 않게)
  return renderOnSheet([el], el.getBoundingClientRect().width);
}

export async function renderCover(): Promise<Blob> {
  const parts = coverParts();
  if (parts.length === 0) throw new Error("cover not found");
  return renderOnSheet(parts, COVER_WIDTH);
}

/** 연말결산 카드(v4.0) 하나. 카드마다 data-recap-card="<key>"를 단다. 어느 화면에서 저장해도 휴대폰 폭으로 그린다 */
export async function renderRecapCard(key: string): Promise<Blob> {
  const el = document.querySelector<HTMLElement>(`[data-recap-card="${key}"]`);
  if (!el) throw new Error("card not found");
  return renderOnSheet([el], COVER_WIDTH);
}

/** 연말결산 한 장(v4.1, RecapPoster): 화면 밖에 432×768로 놓인 것을 1080×1920으로 그린다 */
export async function renderRecapPoster(): Promise<Blob> {
  // 결산 화면은 마지막 장면 가까이 와서야 한 장을 그려 둔다. 끝으로 넘기자마자 누르면 아직 없으므로 잠깐(2초까지) 기다린다
  const find = () => document.querySelector<HTMLElement>("[data-recap-poster]");
  for (let i = 0; i < 40 && !find(); i++) await new Promise((r) => setTimeout(r, 50));
  const el = find();
  if (!el) throw new Error("poster not found");
  await document.fonts.ready;
  return render(el, undefined, 2.5);
}

/** 조각을 복제해 종이 바탕의 임시 판에 세로로 쌓아 그린다. 판은 화면 밖에 두었다가 끝나면 치운다 */
async function renderOnSheet(parts: HTMLElement[], width: number): Promise<Blob> {
  const sheet = document.createElement("div");
  sheet.setAttribute("aria-hidden", "true");
  Object.assign(sheet.style, {
    position: "fixed",
    left: "-100000px",
    top: "0",
    boxSizing: "content-box",
    width: `${Math.round(width)}px`,
    padding: "28px 20px",
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    gap: "20px",
    background: PAPER,
    fontFamily: getComputedStyle(document.body).fontFamily,
    fontVariantNumeric: "tabular-nums",
  });
  for (const part of parts) {
    const copy = part.cloneNode(true) as HTMLElement;
    stripIds(copy);
    dropGridPlacement(copy);
    prepareForImage(copy);
    // 표지 조각은 기울기를 그대로 두고, 사람 카드(바깥 카드 하나)만 편다
    if (parts.length === 1) copy.style.transform = "none";
    sheet.append(copy);
  }
  document.body.append(sheet);
  try {
    await document.fonts.ready;
    // 복제본에도 화면 밖 위치가 따라가므로 그림 안에서는 제자리로 돌린다
    return await render(sheet, { position: "static", left: "0", top: "0" });
  } finally {
    sheet.remove();
  }
}

const SAFE_NAME = /[\\/:*?"<>|\u0000-\u001f]/g;

/** analytalk-<라벨>.png */
export const fileNameFor = (label: string) => `analytalk-${label.replace(SAFE_NAME, "_").trim() || "card"}.png`;

/** 내려받기(파일 저장). 공유 시트를 못 쓰는 곳의 기본 */
export function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 이 기기에서 파일 공유 시트를 쓸 수 있나(손가락으로 누르는 기기 + Web Share 파일 공유) */
function canShareFile(file: File): boolean {
  const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  return touch && typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
}

const errorName = (e: unknown) => (e instanceof DOMException || e instanceof Error ? e.name : "");

/**
 * 휴대폰(손가락으로 누르는 기기)에서 파일 공유가 되면 공유 시트(카톡으로 바로), 아니면 내려받기.
 * 공유 시트를 닫은 것(AbortError)은 조용히 끝낸다. 그림을 만드느라 사용자 동작(탭)이 끝나 공유가 막히면(NotAllowedError, iOS Safari·느린 기기)
 * 몰래 내려받지 않고 "needs_tap"을 돌려준다: 화면이 [공유하기] 버튼을 보이고 그 탭에서 shareAgain을 부른다. 그 밖의 공유 실패는 내려받기로 넘긴다
 */
export async function deliver(blob: Blob, fileName: string): Promise<"shared" | "downloaded" | "cancelled" | "needs_tap"> {
  const file = new File([blob], fileName, { type: "image/png" });
  if (canShareFile(file)) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (e) {
      if (errorName(e) === "AbortError") return "cancelled";
      if (errorName(e) === "NotAllowedError") return "needs_tap";
    }
  }
  download(blob, fileName);
  return "downloaded";
}

/**
 * [공유하기] 탭에서 바로 부른다(탭과 share 사이에 await가 없어야 사용자 동작이 남는다). 또 막히거나 실패하면 내려받기로 마무리한다
 */
export async function shareAgain(blob: Blob, fileName: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], fileName, { type: "image/png" });
  try {
    await navigator.share({ files: [file] });
    return "shared";
  } catch (e) {
    if (errorName(e) === "AbortError") return "cancelled";
  }
  download(blob, fileName);
  return "downloaded";
}
