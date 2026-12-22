"use client";

// 시작 화면의 '내 연재': 이 브라우저에서 만든 연재(/c/[id])로 돌아가는 링크. 서버에 목록 API가 없어 localStorage만 읽는다.
// 열릴 때 24시간 지난 재시도용 페이로드도 지운다(대화 화면에 다시 오지 않아도 PRD 데이터 표의 24시간을 지킨다).
// v3.6(2026-12-02 사용자): 줄 오른쪽 휴지통 아이콘 → 그 줄 아래에서 한 번 더 묻고 대화 홈의 [지금 삭제]와 같이 지운다(removeSeries).
// 목록은 코드가 아니라 브라우저마다라서 다른 코드(또는 지운 코드)로 만든 대화도 보일 수 있다: 서버가 404면 목록에서만 빼고 그렇다고 알린다
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { SERIES_TITLE } from "@/components/episode/model";
import { kstDate } from "@/components/stats/format";
import { Button } from "@/components/ui/button";
import { sweepPayloads } from "@/lib/client/idb";
import { listSeries, type RecentSeries as Entry } from "@/lib/client/recent";
import { DELETE_FAILED, DELETE_GONE, removeSeries } from "@/lib/client/removeSeries";
import { toneLabel } from "@/lib/llm/toneLabel";
import { recapTitle } from "@/lib/recap/build";

const titleOf = (e: Entry) =>
  e.recapYear ? recapTitle(e.recapYear, e.concept) : `${SERIES_TITLE[e.concept]}${e.tone ? ` · ${toneLabel(e.tone, e.concept)}` : ""}`;

export function RecentSeries() {
  const [entries, setEntries] = useState<Entry[]>([]);
  /** 지울지 묻는 줄의 id */
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  /** 지운 뒤 한 줄(목록에서만 뺐을 때). 목록이 비어도 이 줄을 보이도록 카드를 남긴다 */
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void sweepPayloads().catch(() => undefined);
    setEntries(listSeries());
  }, []);

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await removeSeries(id);
    setBusy(false);
    if (result === "failed") {
      setError({ id, text: DELETE_FAILED });
      return;
    }
    setAsking(null);
    setNotice(result === "gone" ? DELETE_GONE : null);
    setEntries(listSeries());
  }

  if (entries.length === 0 && notice === null) return null;
  return (
    <section aria-labelledby="recent-title" className="paper-sheet grid gap-2 bg-sheet p-5">
      <h2 id="recent-title" className="text-base font-bold">
        내 연재
      </h2>
      {entries.length > 0 && (
        <ul className="grid gap-2">
          {entries.map((e) => {
            const title = titleOf(e);
            return (
              <li key={e.id} className="grid gap-2">
                <div className="flex min-w-0 items-stretch rounded-lg border bg-sheet">
                  <Link
                    href={`/c/${e.id}`}
                    className="flex min-h-11 min-w-0 flex-1 items-baseline justify-between gap-2 rounded-l-lg p-3 text-base hover:bg-muted"
                  >
                    <span className="min-w-0 font-medium wrap-anywhere">{title}</span>
                    <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{kstDate(e.createdAt)} 생성</span>
                  </Link>
                  <button
                    type="button"
                    aria-label={`${title} 지우기`}
                    aria-expanded={asking === e.id}
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setAsking(asking === e.id ? null : e.id);
                    }}
                    className="inline-flex w-11 shrink-0 items-center justify-center rounded-r-lg border-l text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-50"
                  >
                    <Trash2 aria-hidden="true" className="size-5" />
                  </button>
                </div>
                {asking === e.id && (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-base">{e.recapYear ? "결산과 공유 링크가" : "리포트와 통계가"} 모두 지워지고 되돌릴 수 없어요.</p>
                    <Button variant="destructive" disabled={busy} onClick={() => remove(e.id)}>
                      정말 지우기
                    </Button>
                    <Button variant="ghost" disabled={busy} onClick={() => setAsking(null)}>
                      취소
                    </Button>
                  </div>
                )}
                {error?.id === e.id && (
                  <p role="alert" className="text-base text-destructive">
                    {error.text}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" className="text-base">
        {notice ?? ""}
      </p>
      <p className="text-base text-muted-foreground">이 브라우저에서 만든 것만 보여요. 30일이 지나면 사라져요.</p>
    </section>
  );
}
