"use client";

// 초대 코드 만들기: 별칭(운영자만 알아보는 이름) + 월 한도 + 한도 없음 → POST /api/admin/invites.
// 코드 원문은 그 응답에만 있어 이 화면에 한 번만 보이고(새로 고치거나 떠나면 다시 볼 수 없다), DB에는 해시만 남는다.
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AdminInvite } from "@/lib/admin/view";
import { copyLink } from "@/lib/client/share";
import { ADMIN_LABEL_MAX, ADMIN_MONTHLY_LIMIT_MAX, DEFAULT_MONTHLY_LIMIT } from "@/lib/config";
import { adminRequest } from "./request";

const INPUT =
  "h-11 w-full min-w-0 rounded-lg border border-input bg-sheet px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-50";

const COPY_TEXT = { copied: "복사했어요.", failed: "복사하지 못했어요. 코드를 길게 눌러 직접 복사해 주세요." } as const;

export function CreateInvite({ onCreated }: { onCreated: (invites: AdminInvite[]) => void }) {
  const [label, setLabel] = useState("");
  const [limit, setLimit] = useState(String(DEFAULT_MONTHLY_LIMIT));
  const [unlimited, setUnlimited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ code: string; label: string } | null>(null);
  const [copied, setCopied] = useState<keyof typeof COPY_TEXT | null>(null);

  const limitNumber = Number(limit);
  const limitOk = /^\d+$/.test(limit.trim()) && limitNumber >= 1 && limitNumber <= ADMIN_MONTHLY_LIMIT_MAX;
  const labelOk = label.trim().length >= 1 && label.trim().length <= ADMIN_LABEL_MAX;
  const ready = labelOk && (unlimited || limitOk) && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    setMade(null);
    setCopied(null);
    const name = label.trim();
    const r = await adminRequest<{ code: string; invites: AdminInvite[] }>("POST", "/api/admin/invites", {
      label: name,
      // 한도 없음이어도 월 한도는 열에 남는다(나중에 한도 없음을 끄면 쓰인다)
      monthlyLimit: limitOk ? limitNumber : DEFAULT_MONTHLY_LIMIT,
      unlimited,
    });
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setMade({ code: r.data.code, label: name });
    onCreated(r.data.invites);
    setLabel("");
    setLimit(String(DEFAULT_MONTHLY_LIMIT));
    setUnlimited(false);
  }

  return (
    <section aria-labelledby="create-invite-title" className="paper-sheet grid min-w-0 gap-4 bg-sheet p-5">
      <header className="grid gap-1">
        <h2 id="create-invite-title" className="text-[1.25rem] leading-tight font-bold tracking-tight">
          초대 코드 만들기
        </h2>
        <p className="text-base leading-relaxed text-muted-foreground">
          별칭은 운영자만 보는 이름이에요. 실명 대신 알아볼 수 있는 이름을 적어 주세요.
        </p>
      </header>
      <form onSubmit={submit} className="grid gap-3">
        <label className="grid gap-1.5 text-base font-medium">
          별칭
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={ADMIN_LABEL_MAX}
            autoComplete="off"
            required
            className={INPUT}
          />
        </label>
        <label className="grid gap-1.5 text-base font-medium">
          월 한도(건)
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={ADMIN_MONTHLY_LIMIT_MAX}
            step={1}
            value={limit}
            disabled={unlimited}
            onChange={(e) => setLimit(e.target.value)}
            className={`${INPUT} tabular-nums`}
          />
        </label>
        <label className="flex items-start gap-2.5 py-2.5 text-base">
          <input type="checkbox" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} className="mt-1 shrink-0" />
          <span>
            한도 없음 <span className="text-muted-foreground">(월 한도·주간 상한·하루 건수를 건너뛰어요. 운영자 시험용)</span>
          </span>
        </label>
        {error && (
          <p role="alert" className="text-base text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" disabled={!ready}>
          {busy ? "만드는 중…" : "코드 만들기"}
        </Button>
      </form>
      {made && (
        <div className="grid min-w-0 gap-2 rounded-xl border border-ink/15 bg-paper p-4">
          <p className="text-base wrap-anywhere">‘{made.label}’ 코드를 만들었어요. 이 코드는 지금 한 번만 보여요.</p>
          <p data-testid="new-invite-code" className="font-mono text-[1.5rem] leading-tight font-bold tracking-widest break-all select-all">
            {made.code}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              className="border-ink/25 bg-sheet"
              onClick={async () => setCopied(await copyLink(made.code))}
            >
              복사
            </Button>
            <span role="status" className="text-base">
              {copied ? COPY_TEXT[copied] : ""}
            </span>
          </div>
          <p className="text-base text-muted-foreground">이 화면을 떠나면 다시 볼 수 없어요. 서버에는 코드의 해시만 남아요.</p>
        </div>
      )}
    </section>
  );
}
