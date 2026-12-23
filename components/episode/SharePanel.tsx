"use client";

// 대화 홈의 [공유] 영역: 링크를 만들어 카톡으로 보내거나 복사한다. 링크는 바로 폐기할 수 있다(범위·숨김 선택은 없다. 리포트가 한 편이다).
// 링크 원문은 처음 만든 응답에만 와서 이 브라우저에 둔다(lib/client/share). 다른 기기에서 만든 링크는 다시 보여 주지 못한다.
// 공유 시트 제목에는 이름을 넣지 않고 '연재 제목 · 말투'만 쓴다.
// v3.6(2026-12-02 사용자): 리포트 화면은 아래 패널 대신 오른쪽 위 [공유]가 팝업(네이티브 <dialog>)을 연다(ShareButton).
// [공유]는 [← 대화 홈]처럼 링크 모양(테두리 없음)이고, 팝업에는 패널과 같은 안내 문구가 있다.
// 상태·동작(useShareLink)과 버튼 묶음(ShareControls)은 두 곳이 같이 쓴다
// v3.17: 리포트로 퀴즈를 낼 수 있으면 [퀴즈 보내기]가 같은 링크 뒤 /quiz('누가 한 말일까?')를 공유 시트로 보낸다(없으면 복사)
// v4.3: AI 리포트 없이 결산만 만든 대화는 링크 자체가 /recap이다(제목도 결산 제목). 연재·말투·인용 이야기는 나오지 않는다
// v4.5: AI가 쓴 장면이 있는 결산은 [연말결산 보내기] 앞에서 그 장면을 뺄 수 있다. 빼면 이름·숫자만 보이는 다른 링크를 보낸다(lib/server/recapLink)
// v4.0: 연말결산을 낼 수 있는 대화(10월~이듬해 2월)면 [연말결산 보내기]가 같은 링크 뒤 /recap을 보낸다(없으면 복사)
import { useMemo, useRef, useState } from "react";
import { Highlight } from "@/components/scrap/Highlight";
import { Paper } from "@/components/scrap/Paper";
import { Button } from "@/components/ui/button";
import {
  copyLink,
  createRecapLink,
  createShare,
  forgetShareUrl,
  recallShareUrl,
  rememberShareUrl,
  revokeShare,
  shareOrCopy,
} from "@/lib/client/share";
import { SUBMIT_TEXT } from "@/lib/client/submit";
import { NO_REPORT } from "@/lib/config";
import { toneLabel } from "@/lib/llm/toneLabel";
import { buildQuiz } from "@/lib/quiz/build";
import { buildRecap, recapTitle } from "@/lib/recap/build";
import { type ConversationView, kstDay, SERIES_TITLE } from "./model";

const SHARE_TEXT = {
  notice: (expiresAt: string) =>
    `링크를 받은 사람은 초대 코드 없이 읽을 수 있어요. 표시 이름과 인용된 대화 원문이 함께 보여요. 대화와 함께 ${kstDay(expiresAt)}에 사라져요`,
  recapNotice: (expiresAt: string) =>
    `링크를 받은 사람은 초대 코드 없이 결산을 볼 수 있어요. 표시 이름과 횟수만 보이고 대화 내용은 없어요. ${kstDay(expiresAt)}에 사라져요`,
  otherDevice: "이 기기에서 만든 링크가 아니에요. 새 링크가 필요하면 폐기 후 다시 만드세요",
  revokeWarning: "폐기하면 이전 링크는 바로 열리지 않아요(404). 다시 공유하려면 새 링크를 만들어야 해요.",
  revoked: "링크를 폐기했어요. 이전 링크는 이제 열리지 않아요.",
  conflict: "다른 곳에서 바뀌었어요. 다시 시도해 주세요",
  generic: "처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
  aiOn: "사건·한마디·상·예언에 실제 대화 몇 줄이 보여요.",
  aiOff: "[연말결산 보내기]로 보낸 링크에는 이름과 숫자만 보이고, 거기서 리포트로 넘어갈 수 없어요.",
  shared: "공유했어요.",
  copied: "링크를 복사했어요. 카톡 대화방에 붙여 넣어 주세요.",
  // 링크를 만든 요청을 기다리는 사이 사용자 활성화가 끊기면(Safari 등) 자동 복사가 막힌다. 버튼을 다시 누르면 된다
  copyFailed: "복사하지 못했어요. [링크 복사]를 다시 누르거나 위 주소를 길게 눌러 복사해 주세요.",
} as const;

type Notice = { text: string; error: boolean } | null;

const RESULT_NOTICE: Record<"shared" | "copied" | "cancelled" | "failed", Notice> = {
  shared: { text: SHARE_TEXT.shared, error: false },
  copied: { text: SHARE_TEXT.copied, error: false },
  cancelled: null,
  failed: { text: SHARE_TEXT.copyFailed, error: true },
};

const noticeOf = (c: ConversationView) => (c.report.status === NO_REPORT ? SHARE_TEXT.recapNotice : SHARE_TEXT.notice)(c.expiresAt);

type ShareLink = ReturnType<typeof useShareLink>;

/** 공유 링크 상태와 동작. 링크 원문은 이 브라우저가 기억한 것만 있다 */
function useShareLink(id: string, c: ConversationView, onChanged: () => Promise<void>) {
  // 이 영역은 대화를 불러온 뒤 브라우저에서만 그려진다(서버 렌더 때는 PageState)
  const [url, setUrl] = useState<string | null>(() => recallShareUrl(id));
  const [canShare] = useState(() => typeof navigator !== "undefined" && typeof navigator.share === "function");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  /** AI 장면을 뺀 결산 링크(v4.5). null이면 넣어서 보낸다 */
  const [numbersLink, setNumbersLink] = useState<string | null>(null);
  /** 다시 그리기 전의 두 번째 탭도 막는다(동시 요청은 409가 된다) */
  const inFlight = useRef(false);

  const recapOnly = c.report.status === NO_REPORT;
  const recapYear = useMemo(() => buildRecap(c.stats)?.year ?? null, [c.stats]);
  const recapName = recapYear === null ? null : recapTitle(recapYear, c.concept);
  const title = recapOnly && recapName ? recapName : `${SERIES_TITLE[c.concept]} · ${toneLabel(c.tone, c.concept)}`;
  /** 보낼 주소. 결산만 만든 대화는 결산 화면을 바로 연다 */
  const toSend = (base: string) => (recapOnly ? `${base.replace(/\/+$/, "")}/recap` : base);
  const link = c.shared && url ? toSend(url) : null;
  // 리포트가 아직 없고 공유 중도 아니면 보여 줄 것이 없다. 공유 중이면 폐기할 수 있어야 한다
  const visible = c.report.content !== null || c.shared || recapOnly;

  async function run(task: () => Promise<Notice>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    try {
      setNotice(await task());
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  /** 실패 응답: 409·404면 대화를 다시 읽는다(404면 대화 홈이 '찾을 수 없음'으로 바뀐다) */
  async function failure(status: number): Promise<Notice> {
    if (status === 409 || status === 404) await onChanged();
    if (status === 409) return { text: SHARE_TEXT.conflict, error: true };
    if (status === 401) return { text: SUBMIT_TEXT.session, error: true };
    return { text: SHARE_TEXT.generic, error: true };
  }

  /** [링크 만들기]. 새 링크가 나오면 기억하고 바로 보내기·복사로 간다 */
  async function submit(): Promise<Notice> {
    const r = await createShare(id);
    if (!r.ok) return failure(r.status);
    let next: Notice;
    if (r.url) {
      rememberShareUrl(id, r.url);
      setUrl(r.url);
      next = RESULT_NOTICE[await shareOrCopy(toSend(r.url), title)];
    } else {
      // 다른 탭이 먼저 만들었다. 링크는 기억해 둔 것을 그대로 쓴다(없으면 다른 기기에서 만든 링크다)
      setUrl(recallShareUrl(id));
      next = null;
    }
    await onChanged();
    return next;
  }

  async function revoke(): Promise<Notice> {
    const r = await revokeShare(id);
    setAsking(false);
    if (!r.ok && r.status !== 404) return failure(r.status);
    forgetShareUrl(id);
    setUrl(null);
    setNumbersLink(null);
    await onChanged();
    return r.ok ? { text: SHARE_TEXT.revoked, error: false } : null;
  }

  // 퀴즈 링크(v3.17): 공유 링크 뒤 /quiz. 퀴즈로 낼 문제(인용 + v3.18 기록)가 모자라면 버튼이 없다
  const hasQuiz = useMemo(() => (c.report.content ? buildQuiz(c.report.content, c.stats).length > 0 : false), [c.report.content, c.stats]);
  const quizLink = link && hasQuiz ? `${link.replace(/\/+$/, "")}/quiz` : null;

  // 연말결산 링크(v4.0): 공유 링크 뒤 /recap. 결산만 만든 대화는 위 링크가 이미 결산이라 따로 없다.
  // v4.5: AI 장면을 뺐으면 서버가 만들어 준 결산 전용 링크. 스위치를 끌 때 미리 받아 둔다(보낼 때 받으면 공유 시트가 막힌다)
  const recapLink = link && recapName && !recapOnly ? (numbersLink ?? `${link.replace(/\/+$/, "")}/recap`) : null;
  const aiScenes = recapLink !== null && recapYear !== null && c.report.content?.recap?.year === recapYear;

  /** AI 장면 넣기·빼기. 끄기는 결산 전용 링크를 받은 다음에만 꺼진 것으로 보인다 */
  async function toggleAi(): Promise<Notice> {
    if (numbersLink !== null || !url) {
      setNumbersLink(null);
      return null;
    }
    const r = await createRecapLink(id, url);
    if (!r.ok) return failure(r.status);
    setNumbersLink(r.url);
    return null;
  }

  const send = async () => (link ? RESULT_NOTICE[await shareOrCopy(link, title)] : null);
  const sendQuiz = async () => (quizLink ? RESULT_NOTICE[await shareOrCopy(quizLink, `누가 한 말일까? · ${title}`)] : null);
  const sendRecap = async () => (recapLink && recapName ? RESULT_NOTICE[await shareOrCopy(recapLink, recapName)] : null);
  const copy = async () => (link ? RESULT_NOTICE[await copyLink(link)] : null);

  return { shared: c.shared, visible, link, quizLink, recapLink, aiScenes, aiOn: numbersLink === null, toggleAi, canShare, busy, asking, setAsking, notice, run, submit, revoke, send, copy, sendQuiz, sendRecap };
}

/** [링크 만들기] 또는 링크 + [링크 공유](공유 시트, v3.6 사용자: "카톡으로 보내기"에서 바꿈)·[링크 복사] + [링크 폐기](한 번 더 묻는다) + 결과 한 줄 */
function ShareControls({ share: s }: { share: ShareLink }) {
  return (
    <>
      {!s.shared ? (
        <Button className="justify-self-start" disabled={s.busy} onClick={() => s.run(s.submit)}>
          링크 만들기
        </Button>
      ) : (
        <div className="grid gap-3">
          {s.link ? (
            <div className="grid gap-2">
              <p className="rounded-lg bg-muted px-3 py-2 font-mono text-sm break-all select-all">{s.link}</p>
              <div className="flex flex-wrap gap-2">
                {s.canShare && (
                  <Button disabled={s.busy} onClick={() => s.run(s.send)}>
                    링크 공유
                  </Button>
                )}
                <Button variant="outline" disabled={s.busy} onClick={() => s.run(s.copy)}>
                  링크 복사
                </Button>
                {s.recapLink && (
                  <Button variant="outline" disabled={s.busy} onClick={() => s.run(s.sendRecap)}>
                    연말결산 보내기
                  </Button>
                )}
                {s.quizLink && (
                  <Button variant="outline" disabled={s.busy} onClick={() => s.run(s.sendQuiz)}>
                    퀴즈 보내기
                  </Button>
                )}
              </div>
              {s.aiScenes && (
                <div>
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-base">
                    <input type="checkbox" className="size-5 accent-ink" checked={s.aiOn} disabled={s.busy} onChange={() => s.run(s.toggleAi)} />
                    연말결산에 AI 장면 넣기
                  </label>
                  <p className="text-base text-muted-foreground">{s.aiOn ? SHARE_TEXT.aiOn : SHARE_TEXT.aiOff}</p>
                </div>
              )}
            </div>
          ) : (
            <p className="text-base">{SHARE_TEXT.otherDevice}</p>
          )}

          {s.asking ? (
            <div className="grid gap-2">
              <p className="text-base">{SHARE_TEXT.revokeWarning}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="destructive" disabled={s.busy} onClick={() => s.run(s.revoke)}>
                  정말 폐기
                </Button>
                <Button variant="ghost" disabled={s.busy} onClick={() => s.setAsking(false)}>
                  취소
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={s.busy} onClick={() => s.setAsking(true)}>
                링크 폐기
              </Button>
            </div>
          )}
        </div>
      )}

      {s.notice && (
        <p role={s.notice.error ? "alert" : "status"} className={s.notice.error ? "text-base text-destructive" : "text-base text-muted-foreground"}>
          {s.notice.text}
        </p>
      )}
    </>
  );
}

/** 대화 홈의 [공유] 영역(제목 + 안내 + 버튼 묶음) */
export function SharePanel({ id, conversation: c, onChanged }: { id: string; conversation: ConversationView; onChanged: () => Promise<void> }) {
  const share = useShareLink(id, c, onChanged);
  if (!share.visible) return null;
  return (
    <Paper as="section" aria-labelledby="share-title" tilt="right" calm className="grid gap-3 pt-6">
      <h2 id="share-title" className="text-[1.375rem] leading-tight font-bold tracking-tight">
        <Highlight color="mint">공유</Highlight>
      </h2>
      <p className="text-base text-muted-foreground">{noticeOf(c)}</p>
      <ShareControls share={share} />
    </Paper>
  );
}

/** 리포트 화면 오른쪽 위 [공유](링크 모양 버튼): 안내 문구 + 같은 버튼 묶음을 팝업(네이티브 <dialog>, 포커스 가두기·Esc 닫기는 브라우저)으로 연다 */
export function ShareButton({ id, conversation: c, onChanged }: { id: string; conversation: ConversationView; onChanged: () => Promise<void> }) {
  const share = useShareLink(id, c, onChanged);
  const dialog = useRef<HTMLDialogElement>(null);
  if (!share.visible) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex min-h-11 items-center text-base text-ink-soft underline-offset-4 hover:underline"
      >
        공유
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="share-dialog-title"
        aria-describedby="share-dialog-notice"
        className="paper-sheet m-auto w-[min(calc(100%-2rem),26rem)] bg-sheet p-5 text-ink backdrop:bg-ink/40"
      >
        <div className="grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="share-dialog-title" className="text-[1.25rem] leading-tight font-bold tracking-tight">
              공유
            </h2>
            <form method="dialog">
              <Button type="submit" variant="ghost" aria-label="닫기">
                ✕
              </Button>
            </form>
          </div>
          <p id="share-dialog-notice" className="text-base text-muted-foreground">
            {noticeOf(c)}
          </p>
          <ShareControls share={share} />
        </div>
      </dialog>
    </>
  );
}
