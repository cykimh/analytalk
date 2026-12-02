"use client";

// 서비스 설정(analytalk.settings id = 1): 전체 정지([지금 멈추기] → 다시 열 때까지 / [다시 열기]), 주간 상한·월 예산, 주기 시작일(보기만).
// 현황 한 줄은 claim 판정과 같은 범위의 원가 합: 이번 주기(서울 기준일 0시부터)와 최근 7일.
// v3.6(2026-12-02 사용자): AI 키 두 자리(ANTHROPIC_API_KEY·ANTHROPIC_API_KEY_2) 중 새 리포트가 쓸 키를 고른다. 키 값은 보이지 않고 들어 있는지만 보인다
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sticker } from "@/components/scrap/Sticker";
import { type AdminSettings, type ApiKeySlot, pauseText, usdText } from "@/lib/admin/view";
import { ADMIN_USD_MAX } from "@/lib/config";
import { adminRequest } from "./request";

const INPUT =
  "h-9 w-full min-w-0 rounded-md border border-input bg-sheet px-2.5 text-base tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground";

const KEY_SLOTS: { slot: ApiKeySlot; env: string }[] = [
  { slot: 1, env: "ANTHROPIC_API_KEY" },
  { slot: 2, env: "ANTHROPIC_API_KEY_2" },
];

const usdInput = (v: number | null) => (v === null ? "" : String(v));
const usdOk = (s: string) => s.trim() !== "" && Number.isFinite(Number(s)) && Number(s) >= 0 && Number(s) <= ADMIN_USD_MAX;

export function ServiceSettings({ settings, onChange }: { settings: AdminSettings; onChange: (s: AdminSettings) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [weekly, setWeekly] = useState(usdInput(settings.weeklyCapUsd));
  const [monthly, setMonthly] = useState(usdInput(settings.monthlyBudgetUsd));
  const [switched, setSwitched] = useState<ApiKeySlot | null>(null);

  async function send(body: { paused?: boolean; weeklyCapUsd?: number; monthlyBudgetUsd?: number; apiKeySlot?: ApiKeySlot }): Promise<AdminSettings | null> {
    setBusy(true);
    setError(null);
    setSaved(false);
    setSwitched(null);
    const r = await adminRequest<{ settings: AdminSettings }>("PATCH", "/api/admin/settings", body);
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      return null;
    }
    onChange(r.data.settings);
    return r.data.settings;
  }

  async function setPaused(paused: boolean) {
    await send({ paused });
    setAsking(false);
  }

  async function switchKey(slot: ApiKeySlot) {
    const next = await send({ apiKeySlot: slot });
    if (next) setSwitched(next.apiKeySlot);
  }

  async function saveLimits(e: FormEvent) {
    e.preventDefault();
    if (!usdOk(weekly) || !usdOk(monthly)) return;
    const next = await send({ weeklyCapUsd: Number(weekly), monthlyBudgetUsd: Number(monthly) });
    if (!next) return;
    // 서버가 센트로 반올림한 값으로 맞춘다
    setWeekly(usdInput(next.weeklyCapUsd));
    setMonthly(usdInput(next.monthlyBudgetUsd));
    setSaved(true);
  }

  return (
    <section aria-labelledby="service-title" className="paper-sheet grid min-w-0 gap-4 bg-sheet p-4">
      <h2 id="service-title" className="text-[1.125rem] leading-tight font-bold tracking-tight">
        서비스 설정
      </h2>

      <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold">전체 정지</h3>
          {settings.paused ? (
            <Button size="compact" disabled={busy} onClick={() => setPaused(false)}>
              다시 열기
            </Button>
          ) : (
            !asking && (
              <Button size="compact" variant="destructive" disabled={busy} onClick={() => setAsking(true)}>
                지금 멈추기
              </Button>
            )
          )}
        </div>
        <p role="status" className="text-sm leading-relaxed">
          {pauseText(settings)}
        </p>
        {!settings.paused && asking && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm">모든 코드의 새 리포트·다시 쓰기가 막혀요(쓰는 중인 건 끝까지).</p>
            <Button size="compact" variant="destructive" disabled={busy} onClick={() => setPaused(true)}>
              정말 멈추기
            </Button>
            <Button size="compact" variant="ghost" disabled={busy} onClick={() => setAsking(false)}>
              취소
            </Button>
          </div>
        )}
      </div>

      <section aria-labelledby="api-key-title" className="grid gap-2">
        <h3 id="api-key-title" className="text-base font-bold">
          AI 키
        </h3>
        <p className="text-sm text-muted-foreground">새 리포트·다시 쓰기가 쓸 키. 쓰는 중인 리포트는 원래 키로 끝까지. 크레딧 정지였다면 바꾼 뒤 [다시 열기].</p>
        <ul className="grid divide-y divide-ink/10 border-y border-ink/10">
          {KEY_SLOTS.map(({ slot, env }) => {
            const current = settings.apiKeySlot === slot;
            const ready = settings.apiKeyReady[slot];
            return (
              <li key={slot} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-base font-bold">키 {slot}</span>
                  {current && <Sticker>지금 쓰는 키</Sticker>}
                  <span className="text-sm text-muted-foreground">
                    <span className="font-mono text-xs break-all">{env}</span> · {ready ? "들어 있음" : "비어 있음"}
                  </span>
                </div>
                {!current && (
                  <Button size="compact" variant="outline" className="border-ink/25 bg-sheet" disabled={busy || !ready} onClick={() => switchKey(slot)}>
                    키 {slot}로 바꾸기
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {!settings.apiKeyReady[settings.apiKeySlot] && (
          <p role="alert" className="text-sm text-destructive">
            지금 쓰는 키가 비어 있어 새 리포트를 만들 수 없어요. Vercel 환경 변수를 확인하거나 다른 키로 바꿔 주세요.
          </p>
        )}
        <p role="status" className="text-sm">
          {switched ? `키 ${switched}로 바꿨어요. 다음 리포트부터 이 키를 써요.` : ""}
        </p>
      </section>

      <div className="grid gap-2">
        <h3 className="text-base font-bold">비용 현황</h3>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm tabular-nums">
          <dt className="text-muted-foreground">이번 주기{settings.cycleStart ? `(${settings.cycleStart}~)` : ""}</dt>
          <dd className="font-bold" data-testid="cycle-cost">
            {usdText(settings.cycleCostUsd)} / 월 예산 {usdText(settings.monthlyBudgetUsd)}
          </dd>
          <dt className="text-muted-foreground">최근 7일</dt>
          <dd className="font-bold" data-testid="week-cost">
            {usdText(settings.weekCostUsd)} / 주간 상한 {usdText(settings.weeklyCapUsd)}
          </dd>
          <dt className="text-muted-foreground">주기 시작일</dt>
          <dd>
            {settings.cycleAnchorDay === null ? "없음" : `매월 ${settings.cycleAnchorDay}일 0시(서울)`}
            <span className="text-muted-foreground"> · 바꾸려면 DB에서</span>
          </dd>
        </dl>
        <p className="text-sm text-muted-foreground">원가는 사용량 원장(측정 스크립트 포함)의 추정 원가 합계예요.</p>
      </div>

      <form onSubmit={saveLimits} className="grid gap-2">
        <h3 className="text-base font-bold">비용 한도</h3>
        <p className="text-sm text-muted-foreground">주간 상한을 넘을 것 같으면 새 리포트를 막고, 월 예산은 남은 날로 나눠 하루 건수를 정해요(한도 없는 코드는 건너뜀).</p>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            주간 상한(달러)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              max={ADMIN_USD_MAX}
              step={0.01}
              value={weekly}
              onChange={(e) => setWeekly(e.target.value)}
              className={INPUT}
            />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            월 예산(달러)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              max={ADMIN_USD_MAX}
              step={0.01}
              value={monthly}
              onChange={(e) => setMonthly(e.target.value)}
              className={INPUT}
            />
          </label>
          <Button type="submit" size="compact" disabled={busy || !usdOk(weekly) || !usdOk(monthly)}>
            한도 저장
          </Button>
        </div>
        <p role="status" className="text-sm">
          {saved ? "저장했어요." : ""}
        </p>
      </form>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
