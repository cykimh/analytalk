"use client";

// 초대 코드 만들기: 별칭(운영자만 알아보는 이름) + 월 한도 + 한도 없음 → POST /api/admin/invites.
// 코드 원문은 그 응답에만 있어 이 화면에 한 번만 보이고(새로 고치거나 떠나면 다시 볼 수 없다), DB에는 해시만 남는다.
// v3.6(2026-12-02 사용자): 코드가 든 초대 링크(처음 화면/#code=…)도 함께 보여 주고 카톡으로 보내거나 복사한다(lib/client/invite)
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AdminInvite } from "@/lib/admin/view";
import { inviteLink } from "@/lib/client/invite";
import { copyLink, shareOrCopy } from "@/lib/client/share";
import { ADMIN_LABEL_MAX, ADMIN_MONTHLY_LIMIT_MAX, DEFAULT_MONTHLY_LIMIT } from "@/lib/config";
import { adminRequest } from "./request";

const INPUT =
  "h-9 w-full min-w-0 rounded-md border border-input bg-sheet px-2.5 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-50";

const COPY_TEXT = {
  code: { copied: "복사했어요.", failed: "복사하지 못했어요. 코드를 길게 눌러 직접 복사해 주세요." },
  link: { copied: "링크를 복사했어요. 카톡 대화방에 붙여 넣어 주세요.", failed: "복사하지 못했어요. 링크를 길게 눌러 직접 복사해 주세요." },
} as const;
const SHARE_TITLE = "analytalk 초대";

export function CreateInvite({ onCreated }: { onCreated: (invites: AdminInvite[]) => void }) {
  const [label, setLabel] = useState("");
  const [limit, setLimit] = useState(String(DEFAULT_MONTHLY_LIMIT));
  const [unlimited, setUnlimited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ code: string; label: string; link: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [canShare] = useState(() => typeof navigator !== "undefined" && typeof navigator.share === "function");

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
    setNotice(null);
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
    setMade({ code: r.data.code, label: name, link: inviteLink(window.location.origin, r.data.code) });
    onCreated(r.data.invites);
    setLabel("");
    setLimit(String(DEFAULT_MONTHLY_LIMIT));
    setUnlimited(false);
  }

  return (
    <section aria-labelledby="create-invite-title" className="paper-sheet grid min-w-0 gap-3 bg-sheet p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="create-invite-title" className="text-[1.125rem] leading-tight font-bold tracking-tight">
          초대 코드 만들기
        </h2>
        <p className="text-sm text-muted-foreground">별칭은 운영자만 봐요(실명 대신)</p>
      </header>
      <form onSubmit={submit} className="grid gap-2">
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
          <label className="grid min-w-0 gap-1 text-sm font-medium">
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
          <label className="grid min-w-0 gap-1 text-sm font-medium">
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
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-h-9 items-center gap-2 text-sm">
            <input type="checkbox" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} className="shrink-0" />
            <span>
              한도 없음 <span className="text-muted-foreground">(운영자 시험용)</span>
            </span>
          </label>
          <Button type="submit" size="compact" disabled={!ready}>
            {busy ? "만드는 중…" : "코드 만들기"}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
      {made && (
        <div className="grid min-w-0 gap-2 rounded-lg border border-ink/15 bg-paper p-3">
          <p className="text-sm wrap-anywhere">‘{made.label}’ 코드예요. 코드와 링크는 지금 한 번만 보여요.</p>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <p data-testid="new-invite-code" className="min-w-0 font-mono text-[1.125rem] leading-tight font-bold tracking-widest break-all select-all">
              {made.code}
            </p>
            <Button size="compact" variant="outline" className="border-ink/25 bg-sheet" onClick={async () => setNotice(COPY_TEXT.code[await copyLink(made.code)])}>
              복사
            </Button>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <p data-testid="new-invite-link" className="min-w-0 flex-1 basis-48 rounded-md bg-sheet px-2 py-1.5 font-mono text-xs break-all select-all">
              {made.link}
            </p>
            {canShare && (
              <Button
                size="compact"
                onClick={async () => {
                  const r = await shareOrCopy(made.link, SHARE_TITLE);
                  setNotice(r === "shared" ? "공유했어요." : r === "cancelled" ? null : COPY_TEXT.link[r]);
                }}
              >
                카톡으로 보내기
              </Button>
            )}
            <Button size="compact" variant="outline" className="border-ink/25 bg-sheet" onClick={async () => setNotice(COPY_TEXT.link[await copyLink(made.link)])}>
              링크 복사
            </Button>
            <span role="status" className="text-sm">
              {notice ?? ""}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">링크를 열면 초대 코드 칸이 채워져 있어요. 떠나면 다시 볼 수 없어요(서버에는 해시만).</p>
        </div>
      )}
    </section>
  );
}
