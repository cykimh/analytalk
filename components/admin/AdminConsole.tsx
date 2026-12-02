"use client";

// /admin(v3.5): 관리자 코드로 들어온 사람만 본다(app/admin/page.tsx가 아니면 /로 보낸다).
// 위에서부터 초대 코드 만들기 → 초대 코드 목록(폐기) → 서비스 설정(전체 정지·주간 상한·월 예산, 현황).
// 처음 데이터는 서버 컴포넌트가 읽어 넘기고, 바꾸는 요청은 응답의 새 목록·설정으로 그 자리를 바꾼다.
// v3.6(2026-12-02 사용자): 촘촘하게. 카드 p-4·간격 3, 작은 제목 18px, 설명 14px, 버튼 compact(36px), 입력 36px(글자는 16px: iOS 확대 방지)
import Link from "next/link";
import { useState } from "react";
import type { AdminView } from "@/lib/admin/view";
import { CreateInvite } from "./CreateInvite";
import { InviteList } from "./InviteList";
import { ServiceSettings } from "./ServiceSettings";

export function AdminConsole({ initial }: { initial: AdminView }) {
  const [invites, setInvites] = useState(initial.invites);
  const [settings, setSettings] = useState(initial.settings);
  return (
    <main className="mx-auto grid w-full max-w-2xl min-w-0 gap-3 px-4 py-6">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h1 className="text-[1.5rem] leading-tight font-bold tracking-tight">관리자</h1>
        <nav>
          <Link href="/" className="inline-flex min-h-9 items-center text-sm text-ink-soft underline-offset-4 hover:underline">
            ← 처음 화면
          </Link>
        </nav>
      </header>
      <CreateInvite onCreated={setInvites} />
      <InviteList invites={invites} onChange={setInvites} />
      <ServiceSettings settings={settings} onChange={setSettings} />
    </main>
  );
}
