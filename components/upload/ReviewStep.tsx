"use client";

// 보낼 내용 확인: 요약표(방·말투, 기간(5년보다 길면 최근 5년 안내), 메시지·읽을 범위, 분석할 사람, 뺀 멤버, 가린 항목) → 단톡방 동의 →
// [리포트 만들기] → 맨 아래 고지(PRD 4장). 2026-12-01 사용자: 미리보기 20줄은 뺐다(보내는 내용은 e2e 가 요청 본문으로 확인한다).
// 위험 신호(자해·폭력) 메시지는 이미 빼고 만든 페이로드라 막지 않고, 뺀 개수와 상담 전화만 알린다.
// 직장·팀이면 버튼 대신 통계(AI는 M3)를 보인다. 단톡방이면 동의 체크 뒤에 만들 수 있다.
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { readRange } from "@/components/episode/model";
import { formatCount } from "@/components/stats/format";
import { StatsDashboard } from "@/components/stats/StatsDashboard";
import { MAX_ANALYSIS_MONTHS } from "@/lib/config";
import type { PickableTone } from "@/lib/llm/concepts";
import type { Payload } from "@/lib/payload/build";
import { KIND_LABEL, sendSummary, ladderLabel, TONE_EMOJI } from "./flow";
import { StepFrame } from "./StepFrame";

const MASK_LABEL: Record<string, string> = {
  phone: "전화번호",
  email: "이메일",
  account: "계좌",
  rrn: "주민번호",
  password: "비밀번호",
  url: "링크(사이트 이름만 남김)",
};

/** 요약표 한 줄 — 왼쪽 이름, 오른쪽 값(넘치면 아래로 접힌다). note 는 값 아래 작은 안내 */
function Row({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{children}</dd>
      {note && <dd className="basis-full text-right text-base text-muted-foreground">{note}</dd>}
    </div>
  );
}

export function ReviewStep({
  payload,
  excluded,
  safetyDropped,
  busy,
  onBack,
  onCreate,
  cut,
  wholeFallback = false,
}: {
  payload: Payload;
  /** 분석에서 뺀 멤버(카톡 이름·메시지 수). 화면에만 보이고 보내지 않는다 */
  excluded: { name: string; count: number }[];
  /** 위험 신호(자해·폭력) 때문에 빼고 보내는 메시지 수 */
  safetyDropped: number;
  busy: boolean;
  onBack: () => void;
  onCreate: () => void;
  /** 분석 기간(최근 MAX_ANALYSIS_MONTHS개월, 연말결산이면 그해) 밖이라 빼는 메시지 수. 0이면 대화 전체다 */
  cut: number;
  /** 최근 5년에 두 사람 이상 말하지 않아 대화 전체로 만든 경우 */
  wholeFallback?: boolean;
}) {
  const [told, setTold] = useState(false);
  const s = sendSummary(payload, excluded);
  const masked = Object.entries(payload.maskCounts).filter(([, n]) => n > 0);
  const group = payload.kind === "group";
  const work = payload.kind === "work";
  const note = work
    ? "직장·팀 리포트는 M3에서 열려요. 지금은 통계만 볼 수 있어요."
    : group && !told
      ? "방 사람들에게 말한 뒤에 만들 수 있어요."
      : "리포트는 몇 분 걸려요. 창을 닫아도 서버에서 계속 써요.";

  return (
    <StepFrame title="보낼 내용 확인" onBack={onBack} busy={busy}>
      {/* 2026-12-01 — 한 줄에 "이름 · 값"으로 맞춘 요약표(미리보기 20줄은 뺐다). 덧붙는 안내는 값 아래 작은 줄 */}
      <dl className="divide-y rounded-xl border bg-sheet text-base tabular-nums">
        <Row label="방">
          {KIND_LABEL[payload.kind]}
          {!work && (
            <>
              {" · "}
              <span aria-hidden="true">{TONE_EMOJI[payload.tone as PickableTone] ?? ""} </span>
              {ladderLabel(payload.tone, payload.concept)}
            </>
          )}
        </Row>
        <Row
          label="기간"
          note={
            payload.recapYear !== undefined
              ? `${payload.recapYear}년 연말결산${cut > 0 ? `(다른 해 ${formatCount(cut)}개 메시지는 빼요)` : ""}`
              : cut > 0
              ? `최근 ${MAX_ANALYSIS_MONTHS / 12}년(그 앞 ${formatCount(cut)}개 메시지는 빼요)`
              : wholeFallback
                ? `최근 ${MAX_ANALYSIS_MONTHS / 12}년에는 두 사람 이상 말하지 않아서 대화 전체로 만들어요.`
                : undefined
          }
        >
          {s.period}
        </Row>
        <Row label="메시지" note={readRange(s.sent)}>
          {formatCount(s.total)}개
        </Row>
        <Row label="분석할 사람">{payload.members.length}명</Row>
        <Row label="뺀 멤버">{s.excluded.length === 0 ? "없음" : s.excluded.map((e) => `${e.name} ${formatCount(e.count)}개`).join(", ")}</Row>
        <Row
          label="가린 항목"
          note={masked.length > 0 ? masked.map(([k, n]) => `${MASK_LABEL[k] ?? k} ${formatCount(n)}`).join(" · ") : undefined}
        >
          {formatCount(s.masked)}개
        </Row>
      </dl>

      {safetyDropped > 0 && (
        <p className="text-base tabular-nums">위험할 수 있는 메시지 {formatCount(safetyDropped)}개는 빼고 보내요</p>
      )}
      {work ? (
        <div className="grid gap-3">
          <p className="text-base text-muted-foreground">{note}</p>
          <StatsDashboard stats={payload.stats} kind={payload.kind} look="plain" />
        </div>
      ) : (
        <div className="grid gap-3">
          {group && (
            <label className="flex items-center gap-2.5 py-2.5 text-base">
              <input type="checkbox" checked={told} onChange={(e) => setTold(e.target.checked)} />
              방 사람들에게 말했어요
            </label>
          )}
          <Button size="lg" disabled={busy || work || (group && !told)} onClick={onCreate}>
            {busy ? "보내는 중…" : "리포트 만들기"}
          </Button>
          <p className="text-base text-muted-foreground">{note}</p>
        </div>
      )}
      <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">
        표시 이름과 대화 본문(전화·이메일·계좌·주민번호·비밀번호는 가리고 링크는 사이트 이름만)이 미국 Anthropic으로 가요. 표시 이름은 30일
        보관되고 공유 링크에 보여요. 뺀 멤버의 메시지는 보내지 않아요.
      </p>
    </StepFrame>
  );
}
