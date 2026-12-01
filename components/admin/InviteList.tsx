"use client";

// 초대 코드 목록: 별칭·관리자 표시·이번 주기 사용 수·만든 날·폐기 여부. 줄마다 [폐기] → 한 번 더 묻고 DELETE /api/admin/invites/[id].
// 지금 이 화면을 연 관리자 코드는 폐기할 수 없다(버튼이 없고 서버도 409로 막는다). 폐기는 되돌릴 수 없다(그 코드의 세션이 바로 끊긴다).
import { useState } from "react";
import { Sticker } from "@/components/scrap/Sticker";
import { Button } from "@/components/ui/button";
import { type AdminInvite, isoDate, usageText } from "@/lib/admin/view";
import { cn } from "@/lib/utils";
import { adminRequest } from "./request";

export function InviteList({ invites, onChange }: { invites: AdminInvite[]; onChange: (invites: AdminInvite[]) => void }) {
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = invites.filter((i) => i.revokedAt === null).length;

  async function revoke(id: string) {
    setBusy(true);
    setError(null);
    const r = await adminRequest<{ invites: AdminInvite[] }>("DELETE", `/api/admin/invites/${encodeURIComponent(id)}`);
    setBusy(false);
    setAsking(null);
    if (r.ok) onChange(r.data.invites);
    else setError(r.message);
  }

  return (
    <section aria-labelledby="invite-list-title" className="paper-sheet grid min-w-0 gap-4 bg-sheet p-5">
      <header className="grid gap-1">
        <h2 id="invite-list-title" className="text-[1.25rem] leading-tight font-bold tracking-tight">
          초대 코드 목록
        </h2>
        <p className="text-base text-muted-foreground tabular-nums">
          모두 {invites.length}개 · 쓰는 중 {active}개. 사용 수는 이번 주기에 만든 리포트(지운 대화 포함, 거절·한도 오류는 빼고)예요.
        </p>
      </header>
      {invites.length === 0 ? (
        <p className="text-base text-muted-foreground">아직 코드가 없어요.</p>
      ) : (
        <ul className="grid gap-2">
          {invites.map((i) => {
            const revoked = i.revokedAt !== null;
            return (
              <li key={i.id} className={cn("grid min-w-0 gap-2 rounded-lg border bg-sheet p-3", revoked && "opacity-70")}>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="min-w-0 text-base font-bold wrap-anywhere">{i.label}</span>
                  {i.admin && <Sticker>관리자</Sticker>}
                  {i.self && <Sticker>지금 쓰는 코드</Sticker>}
                  {revoked && <Sticker>폐기됨</Sticker>}
                </div>
                <p className="text-base text-muted-foreground tabular-nums">
                  {usageText(i)} · {isoDate(i.createdAt)} 만듦{revoked ? ` · ${isoDate(i.revokedAt)} 폐기` : ""}
                </p>
                {!revoked &&
                  !i.self &&
                  (asking === i.id ? (
                    <div className="grid gap-2">
                      <p className="text-base">이 코드로 들어온 사람은 바로 쓸 수 없게 돼요. 되돌릴 수 없어요.</p>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="destructive" disabled={busy} onClick={() => revoke(i.id)}>
                          정말 폐기
                        </Button>
                        <Button variant="ghost" disabled={busy} onClick={() => setAsking(null)}>
                          취소
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      variant="destructive"
                      className="justify-self-start"
                      aria-label={`${i.label} 폐기`}
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        setAsking(i.id);
                      }}
                    >
                      폐기
                    </Button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-base text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
