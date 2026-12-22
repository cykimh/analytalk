"use client";

// 연말결산의 저장·공유 묶음(v4.0). [결산 링크 보내기]는 지금 주소(공유 링크·데모)를 공유 시트로 보내고(없으면 복사), 카드 버튼은 그 카드를
// 이 브라우저 안에서 PNG로 만들어 공유 시트·내려받기로 넘긴다(리포트의 [이미지로 저장]과 같은 방식). 한 장 요약이 주 버튼이다
import { useState } from "react";
import { renderRecapCard } from "@/components/episode/captureImage";
import { useImageSave } from "@/components/episode/useImageSave";
import { Button } from "@/components/ui/button";
import { shareOrCopy } from "@/lib/client/share";

const LINK_NOTICE = {
  shared: "공유했어요.",
  copied: "링크를 복사했어요. 카톡 대화방에 붙여 넣어 주세요.",
  failed: "복사하지 못했어요. 주소창의 주소를 길게 눌러 복사해 주세요.",
  cancelled: "",
} as const;

export function RecapActions({ cards, title, link }: { cards: { key: string; label: string }[]; title: string; link: boolean }) {
  const { busy, message, pending, run, shareNow } = useImageSave<string>();
  const [notice, setNotice] = useState("");
  const [first, ...rest] = cards;
  const save = (c: { key: string; label: string }) => {
    setNotice("");
    void run(c.key, c.label, () => renderRecapCard(c.key));
  };

  return (
    <section aria-labelledby="recap-save-title" className="grid gap-3">
      <p id="recap-save-title" className="text-[1.125rem] leading-tight font-bold">
        단톡방에 보내기
      </p>
      <div className="flex flex-wrap gap-2">
        {link && (
          <Button type="button" size="lg" onClick={async () => setNotice(LINK_NOTICE[await shareOrCopy(window.location.href, title)])}>
            결산 링크 보내기
          </Button>
        )}
        <Button type="button" size="lg" variant={link ? "outline" : "default"} disabled={busy !== null} aria-busy={busy === first.key} onClick={() => save(first)}>
          {first.label} 이미지
        </Button>
      </div>
      <p className="text-base text-ink-soft">카드 하나씩 사진으로 저장할 수도 있어요.</p>
      <ul role="list" className="flex flex-wrap gap-2">
        {rest.map((c) => (
          <li key={c.key}>
            <Button type="button" variant="outline" disabled={busy !== null} aria-busy={busy === c.key} onClick={() => save(c)}>
              {c.label}
            </Button>
          </li>
        ))}
      </ul>
      <p role="status" aria-live="polite" className="min-h-6 text-base text-ink-soft">
        {notice || message}
      </p>
      {pending && (
        <Button type="button" className="justify-self-start" onClick={shareNow}>
          공유하기
        </Button>
      )}
    </section>
  );
}
