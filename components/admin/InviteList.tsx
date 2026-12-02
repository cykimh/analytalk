"use client";

// 초대 코드 목록: 별칭·관리자 표시·이번 주기 사용 수·만든 날·폐기 여부. 줄마다 [폐기] → 한 번 더 묻고 DELETE /api/admin/invites/[id].
// 지금 이 화면을 연 관리자 코드는 폐기할 수 없다(버튼이 없고 서버도 409로 막는다). 폐기는 되돌릴 수 없다(그 코드의 세션이 바로 끊긴다).
// v3.6(2026-12-02 사용자): 폐기한 줄에는 [삭제] → 한 번 더 묻고 DELETE /api/admin/invites/[id]/purge로 목록에서 지운다
// (그 코드로 만든 리포트는 보관 기간까지 남고, 이번 주기 원가·건수 셈도 그대로다).
import { useState } from "react";
import { Sticker } from "@/components/scrap/Sticker";
import { Button } from "@/components/ui/button";
import { type AdminInvite, isoDate, usageText } from "@/lib/admin/view";
import { cn } from "@/lib/utils";
import { adminRequest } from "./request";

type Action = "revoke" | "delete";
const ACTION = {
  revoke: { path: "", button: "폐기", confirm: "정말 폐기", ask: "들어온 사람이 바로 못 쓰게 돼요. 되돌릴 수 없어요." },
  delete: { path: "/purge", button: "삭제", confirm: "정말 삭제", ask: "목록에서 지워요. 되돌릴 수 없어요." },
} as const;

export function InviteList({ invites, onChange }: { invites: AdminInvite[]; onChange: (invites: AdminInvite[]) => void }) {
  /** 한 번 더 묻는 줄과 무엇을 묻는지(폐기 또는 삭제) */
  const [asking, setAsking] = useState<{ id: string; action: Action } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = invites.filter((i) => i.revokedAt === null).length;

  async function run(id: string, action: Action) {
    setBusy(true);
    setError(null);
    const r = await adminRequest<{ invites: AdminInvite[] }>("DELETE", `/api/admin/invites/${encodeURIComponent(id)}${ACTION[action].path}`);
    setBusy(false);
    setAsking(null);
    if (r.ok) onChange(r.data.invites);
    else setError(r.message);
  }

  return (
    <section aria-labelledby="invite-list-title" className="paper-sheet grid min-w-0 gap-2 bg-sheet p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="invite-list-title" className="text-[1.125rem] leading-tight font-bold tracking-tight">
          초대 코드 목록
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums">
          모두 {invites.length}개 · 쓰는 중 {active}개
        </p>
      </header>
      <p className="text-sm text-muted-foreground">사용 수 = 이번 주기에 만든 리포트(지운 대화 포함, 거절·한도 오류 제외)</p>
      {invites.length === 0 ? (
        <p className="text-sm text-muted-foreground">아직 코드가 없어요.</p>
      ) : (
        <ul className="grid divide-y divide-ink/10 border-y border-ink/10">
          {invites.map((i) => {
            const revoked = i.revokedAt !== null;
            // 쓰는 코드는 [폐기], 폐기한 코드는 [삭제]. 지금 이 화면을 연 코드는 버튼이 없다
            const action: Action | null = i.self ? null : revoked ? "delete" : "revoke";
            return (
              <li key={i.id} className="grid min-w-0 gap-1.5 py-2">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  {/* 폐기한 줄은 정보만 옅게: [삭제]·확인 줄까지 옅으면 빨간 글자 대비가 4.5:1 아래로 떨어진다 */}
                  <div className={cn("grid min-w-0 gap-0.5", revoked && "opacity-70")}>
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="min-w-0 text-base font-bold wrap-anywhere">{i.label}</span>
                      {i.admin && <Sticker>관리자</Sticker>}
                      {i.self && <Sticker>지금 쓰는 코드</Sticker>}
                      {revoked && <Sticker>폐기됨</Sticker>}
                    </div>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      {usageText(i)} · {isoDate(i.createdAt)} 생성{revoked ? ` · ${isoDate(i.revokedAt)} 폐기` : ""}
                    </p>
                  </div>
                  {action && asking?.id !== i.id && (
                    <Button
                      size="compact"
                      variant="destructive"
                      aria-label={`${i.label} ${ACTION[action].button}`}
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        setAsking({ id: i.id, action });
                      }}
                    >
                      {ACTION[action].button}
                    </Button>
                  )}
                </div>
                {action && asking?.id === i.id && (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm">{ACTION[action].ask}</p>
                    <Button size="compact" variant="destructive" disabled={busy} onClick={() => run(i.id, action)}>
                      {ACTION[action].confirm}
                    </Button>
                    <Button size="compact" variant="ghost" disabled={busy} onClick={() => setAsking(null)}>
                      취소
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
