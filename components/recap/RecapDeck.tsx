"use client";

// 넘겨 보는 연말결산(v4.1, 2026-12-22 사용자: "스포티파이나 유튜브 recap 같은걸 원한거야 이펙트넣어서"): 화면을 가득 채운 장면을 위로 밀어 넘긴다.
// 장면이 60% 넘게 보이면 켜지고(등장 효과가 처음부터), 완전히 벗어나면 꺼진다. ▶는 자동으로 넘긴다. 방향키·스페이스·P·Esc도 된다.
// 기기에서 '동작 줄이기'를 켰으면 움직임 없이 보여 주고, 표지에서 효과를 켤 수 있다. 서버·API는 부르지 않는다
import { ChevronDown, ChevronUp, Pause, Play } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, type PointerEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { pretendardBlack } from "@/app/fonts";
import { renderRecapPoster } from "@/components/episode/captureImage";
import { useImageSave } from "@/components/episode/useImageSave";
import { shareOrCopy } from "@/lib/client/share";
import { recapTitle } from "@/lib/recap/build";
import { deckScenes, type SceneKey } from "@/lib/recap/deck";
import { type BurstTheme, type Confetti, createConfetti } from "./confetti";
import s from "./deck.module.css";
import { type DeckData, LOOK, SceneBody } from "./scenes";
import { RecapPoster } from "./RecapPoster";

const STAY_MS = 5500;
/** 폭죽이 터지는 장면과 그때(ms): 도장이 찍힌 뒤, 이름이 멈춘 뒤, 두 이름이 부딪친 뒤, 카드가 뜬 뒤, 한마디에 도장이 찍힌 뒤 */
const BURST: Partial<Record<SceneKey, [at: number, theme?: BurstTheme]>> = { busiest: [900], king: [3000], couple: [1250, "heart"], laughs: [900, "laugh"], awards: [1500], quote: [3300], prizes: [1500], final: [900] };

const LINK_NOTICE = {
  shared: "공유했어요.",
  copied: "링크를 복사했어요. 카톡 대화방에 붙여 넣어 주세요.",
  failed: "복사하지 못했어요. 주소창의 주소를 길게 눌러 복사해 주세요.",
  cancelled: "",
} as const;

const REDUCE = "(prefers-reduced-motion: reduce)";
const useReducedMotion = () =>
  useSyncExternalStore(
    (changed) => {
      const media = matchMedia(REDUCE);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => matchMedia(REDUCE).matches,
    () => false,
  );

export interface RecapDeckProps extends DeckData {
  /** 지금 주소가 공유할 수 있는 결산 주소일 때만 true */
  link: boolean;
  /** 표지에 붙이는 알림(데모) */
  notice?: string;
  /** 마지막 장면에 더하는 단추(만든 사람 화면의 [공유]) */
  share?: ReactNode;
  /** 마지막 장면 맨 아래 링크 */
  more?: { href: string; label: string };
}

export function RecapDeck({ link, notice, share, more, onClose, ...data }: RecapDeckProps & { onClose: () => void }) {
  const { recap, pair } = data;
  const scenes = useMemo(() => deckScenes(recap), [recap]);
  const last = scenes.length - 1;
  const title = recapTitle(recap.year, pair ? "couple" : "group");

  const deck = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fx = useRef<Confetti | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const [cur, setCur] = useState(0);
  const [lit, setLit] = useState<ReadonlySet<number>>(new Set());
  const [playing, setPlaying] = useState(false);
  const [effects, setEffects] = useState(false);
  const calm = useReducedMotion() && !effects;

  const go = useCallback(
    (k: number) => {
      const el = scroller.current;
      const to = el?.children[Math.max(0, Math.min(last, k))] as HTMLElement | undefined;
      if (el && to) el.scrollTo({ top: to.offsetTop, behavior: calm ? "auto" : "smooth" });
    },
    [last, calm],
  );

  // 보이는 장면을 켜고 끈다
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const items = [...root.children];
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const k = items.indexOf(e.target);
          if (e.intersectionRatio >= 0.6) {
            setCur(k);
            setLit((prev) => (prev.has(k) ? prev : new Set(prev).add(k)));
          } else if (e.intersectionRatio < 0.01) {
            setLit((prev) => (prev.has(k) ? new Set([...prev].filter((x) => x !== k)) : prev));
          }
        }
      },
      { root, threshold: [0, 0.01, 0.6] },
    );
    for (const el of items) seen.observe(el);
    return () => seen.disconnect();
  }, []);

  // 열려 있는 동안 뒤 화면은 스크롤되지 않고, 키보드 포커스는 결산에 있다
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    deck.current?.focus({ preventScroll: true });
    return () => {
      html.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    if (!canvas.current) return;
    const made = createConfetti(canvas.current);
    fx.current = made;
    return () => made.stop();
  }, []);

  const scene = scenes[cur];
  const curLit = lit.has(cur);
  useEffect(() => {
    const burst = BURST[scene];
    if (calm || !curLit || !burst) return;
    const [at, theme] = burst;
    const timer = setTimeout(() => fx.current?.burst(theme), at);
    return () => clearTimeout(timer);
  }, [scene, curLit, calm]);

  // 자동 재생: 장면마다 머물렀다가 다음으로. 마지막에 닿으면 멈춘다
  const stay = LOOK[scene].ms ?? STAY_MS;
  const running = playing && cur < last;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => go(cur + 1), stay);
    return () => clearTimeout(timer);
  }, [running, cur, stay, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || document.querySelector("dialog[open]")) return;
      const onControl = e.target instanceof Element && e.target.closest("a, button") !== null;
      if (["ArrowDown", "ArrowRight", "PageDown"].includes(e.key) || (e.key === " " && !onControl)) go(cur + 1);
      else if (["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key)) go(cur - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(last);
      else if (e.key === "p" || e.key === "P" || e.key === "ㅔ") setPlaying((p) => !p);
      else if (e.key === "Escape") onClose();
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [cur, last, go, onClose]);

  // 마우스를 따라 배경 도형이 움직이고 마지막 카드가 기운다
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (calm || e.pointerType === "touch") return;
    const el = e.currentTarget;
    el.style.setProperty("--mx", ((e.clientX / innerWidth) * 2 - 1).toFixed(3));
    el.style.setProperty("--my", ((e.clientY / innerHeight) * 2 - 1).toFixed(3));
  };
  // 밀지 않고 가볍게 누르면 그 자리에서 터진다
  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    const from = press.current;
    press.current = null;
    if (calm || !from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) return;
    if (e.target instanceof Element && e.target.closest("a, button, dialog")) return;
    fx.current?.pop(e.clientX, e.clientY);
  };

  const start = () => {
    setPlaying(true);
    go(1);
  };
  const extras: Partial<Record<SceneKey, ReactNode>> = {
    cover: (
      <div className="mt-[3vh] grid justify-items-start gap-3">
        <button type="button" className={s.btn} onClick={start}>
          <Play aria-hidden fill="currentColor" className="mr-2 size-5" />
          결산 시작
        </button>
        <p className="text-base font-bold">
          {notice && (
            <>
              {notice}
              <br />
            </>
          )}
          위로 밀어서 직접 넘겨도 돼요.
        </p>
        {calm && (
          <p className="text-base font-bold">
            기기의 ‘동작 줄이기’ 설정에 맞춰 움직임을 뺐어요.
            <button type="button" className={s.link} onClick={() => setEffects(true)}>
              효과 켜기
            </button>
          </p>
        )}
      </div>
    ),
    final: <Actions title={title} link={link} share={share} more={more} onReplay={() => go(0)} onClose={onClose} />,
  };

  return (
    <section
      ref={deck}
      tabIndex={-1}
      aria-labelledby="deck-title"
      data-calm={calm || undefined}
      data-playing={running || undefined}
      className={`${s.deck} ${pretendardBlack.variable}`}
      onPointerMove={onPointerMove}
      onPointerDown={(e) => {
        press.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={onPointerUp}
    >
      <div ref={scroller} className={s.scroller}>
        {scenes.map((key, k) => (
          <section
            key={key}
            data-scene={key}
            data-on={lit.has(k) || undefined}
            className={`${s.scene} ${LOOK[key].dark ? s.dark : ""} ${key === "final" ? s.final : ""}`}
            style={LOOK[key].bg ? { background: LOOK[key].bg } : undefined}
          >
            <SceneBody scene={key} on={lit.has(k)} calm={calm} extra={extras[key]} {...data} />
          </section>
        ))}
      </div>
      <div aria-hidden className={s.grain} />
      <canvas ref={canvas} aria-hidden className={s.fx} />

      <div className={`${s.chrome} ${s.top}`} data-tone={LOOK[scene].dark ? "dark" : undefined} style={{ "--dur": `${stay}ms` } as CSSProperties}>
        <div role="progressbar" aria-label="장면" aria-valuemin={1} aria-valuemax={scenes.length} aria-valuenow={cur + 1} className={s.bars2}>
          {scenes.map((key, k) => (
            <i key={key} data-state={k < cur ? "done" : k === cur ? "on" : undefined}>
              <b />
            </i>
          ))}
        </div>
        <div className={s.topRow}>
          <span aria-hidden>{cur === 0 || cur === last ? "" : title}</span>
          <button type="button" onClick={onClose}>
            카드로 보기 ✕
          </button>
        </div>
      </div>
      <div className={`${s.chrome} ${s.nav}`} data-hidden={cur === last || undefined}>
        <button type="button" aria-label={running ? "일시 정지" : "자동 재생"} onClick={() => (cur === 0 && !playing ? start() : setPlaying(!playing))}>
          {running ? <Pause aria-hidden fill="currentColor" /> : <Play aria-hidden fill="currentColor" />}
        </button>
        <button type="button" aria-label="이전 장면" disabled={cur === 0} onClick={() => go(cur - 1)}>
          <ChevronUp aria-hidden strokeWidth={3} />
        </button>
        <button type="button" aria-label="다음 장면" onClick={() => go(cur + 1)}>
          <ChevronDown aria-hidden strokeWidth={3} />
        </button>
      </div>
      {cur >= last - 1 && <RecapPoster {...data} />}
    </section>
  );
}

function Actions({
  title,
  link,
  share,
  more,
  onReplay,
  onClose,
}: Pick<RecapDeckProps, "link" | "share" | "more"> & { title: string; onReplay: () => void; onClose: () => void }) {
  const { busy, message, pending, run, shareNow } = useImageSave<string>();
  const [note, setNote] = useState("");
  return (
    <div className={s.a} style={{ "--base": "1.4s" } as CSSProperties}>
      <div className={s.actions}>
        {link && (
          <button type="button" className={s.btn} onClick={async () => setNote(LINK_NOTICE[await shareOrCopy(window.location.href, title)])}>
            결산 링크 보내기
          </button>
        )}
        {share}
        <button
          type="button"
          className={`${s.btn} ${link || share ? s.soft : ""}`}
          disabled={busy !== null}
          aria-busy={busy !== null}
          onClick={() => {
            setNote("");
            void run("poster", "결산", renderRecapPoster);
          }}
        >
          이미지로 저장
        </button>
        {pending && (
          <button type="button" className={s.btn} onClick={shareNow}>
            공유하기
          </button>
        )}
      </div>
      <p role="status" aria-live="polite" className="mt-2 min-h-6 text-center text-base font-bold">
        {note || message}
      </p>
      <div className="flex flex-wrap justify-center gap-x-2">
        <button type="button" className={s.link} onClick={onReplay}>
          처음부터 다시
        </button>
        <button type="button" className={s.link} onClick={onClose}>
          카드로 보기
        </button>
        {more && (
          <Link href={more.href} className={s.link}>
            {more.label}
          </Link>
        )}
      </div>
    </div>
  );
}
