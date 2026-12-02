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
  "h-11 w-full min-w-0 rounded-lg border border-input bg-sheet px-3 text-base tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground";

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
    <section aria-labelledby="service-title" className="paper-sheet grid min-w-0 gap-5 bg-sheet p-5">
      <header className="grid gap-1">
        <h2 id="service-title" className="text-[1.25rem] leading-tight font-bold tracking-tight">
          서비스 설정
        </h2>
      </header>

      <div className="grid gap-3">
        <h3 className="text-[1.125rem] font-bold">전체 정지</h3>
        <p role="status" className="text-base leading-relaxed">
          {pauseText(settings)}
        </p>
        {settings.paused ? (
          <Button size="lg" className="justify-self-start" disabled={busy} onClick={() => setPaused(false)}>
            다시 열기
          </Button>
        ) : asking ? (
          <div className="grid gap-2">
            <p className="text-base">모든 코드의 새 리포트·다시 쓰기가 막혀요. 쓰고 있는 리포트는 끝까지 써요.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={busy} onClick={() => setPaused(true)}>
                정말 멈추기
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setAsking(false)}>
                취소
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="destructive" size="lg" className="justify-self-start" disabled={busy} onClick={() => setAsking(true)}>
            지금 멈추기
          </Button>
        )}
      </div>

      <section aria-labelledby="api-key-title" className="grid gap-3">
        <h3 id="api-key-title" className="text-[1.125rem] font-bold">
          AI 키
        </h3>
        <p className="text-base leading-relaxed text-muted-foreground">
          새 리포트·다시 쓰기가 쓸 Anthropic API 키예요. 쓰고 있는 리포트는 원래 키로 끝까지 써요. 크레딧이 떨어져 자동 정지됐다면 키를 바꾼 뒤 위의
          [다시 열기]를 눌러 주세요.
        </p>
        <ul className="grid gap-2">
          {KEY_SLOTS.map(({ slot, env }) => {
            const current = settings.apiKeySlot === slot;
            const ready = settings.apiKeyReady[slot];
            return (
              <li key={slot} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-ink/15 p-3">
                <div className="grid min-w-0 gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold">키 {slot}</span>
                    {current && <Sticker>지금 쓰는 키</Sticker>}
                  </div>
                  <p className="text-base text-muted-foreground">
                    <span className="font-mono text-sm break-all">{env}</span> · {ready ? "들어 있음" : "비어 있음"}
                  </p>
                </div>
                {!current && (
                  <Button variant="outline" className="border-ink/25 bg-sheet" disabled={busy || !ready} onClick={() => switchKey(slot)}>
                    키 {slot}로 바꾸기
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {!settings.apiKeyReady[settings.apiKeySlot] && (
          <p role="alert" className="text-base text-destructive">
            지금 쓰는 키가 비어 있어 새 리포트를 만들 수 없어요. Vercel 환경 변수를 확인하거나 다른 키로 바꿔 주세요.
          </p>
        )}
        <p role="status" className="text-base">
          {switched ? `키 ${switched}로 바꿨어요. 다음 리포트부터 이 키를 써요.` : ""}
        </p>
      </section>

      <div className="grid gap-3">
        <h3 className="text-[1.125rem] font-bold">비용 현황</h3>
        <dl className="grid gap-2 text-base tabular-nums">
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">이번 주기{settings.cycleStart ? `(${settings.cycleStart}부터)` : ""} 원가</dt>
            <dd className="font-bold" data-testid="cycle-cost">
              {usdText(settings.cycleCostUsd)} / 월 예산 {usdText(settings.monthlyBudgetUsd)}
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">최근 7일 원가</dt>
            <dd className="font-bold" data-testid="week-cost">
              {usdText(settings.weekCostUsd)} / 주간 상한 {usdText(settings.weeklyCapUsd)}
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">주기 시작일</dt>
            <dd>
              {settings.cycleAnchorDay === null ? "없음" : `매월 ${settings.cycleAnchorDay}일 0시(서울)`}
              <span className="text-muted-foreground"> · 바꾸려면 DB에서</span>
            </dd>
          </div>
        </dl>
        <p className="text-base text-muted-foreground">원가는 사용량 원장(측정 스크립트 포함)의 추정 원가 합계예요.</p>
      </div>

      <form onSubmit={saveLimits} className="grid gap-3">
        <h3 className="text-[1.125rem] font-bold">비용 한도</h3>
        <p className="text-base leading-relaxed text-muted-foreground">
          주간 상한을 넘을 것 같으면 새 리포트를 막고, 월 예산은 남은 날짜로 나눠 하루 건수를 정해요. 한도 없는 코드는 둘 다 건너뛰어요.
        </p>
        <label className="grid gap-1.5 text-base font-medium">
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
        <label className="grid gap-1.5 text-base font-medium">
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
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={busy || !usdOk(weekly) || !usdOk(monthly)}>
            한도 저장
          </Button>
          <span role="status" className="text-base">
            {saved ? "저장했어요." : ""}
          </span>
        </div>
      </form>

      {error && (
        <p role="alert" className="text-base text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
