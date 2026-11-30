"use client";

// [이미지로 저장](v3.3): 표지와 사람마다 버튼을 두고, 누르면 그 카드를 브라우저 안에서 PNG로 만든다(captureImage). 리포트(#report-capture) 바깥 아래에 둔다.
// 휴대폰은 공유 시트(파일 공유가 되면), 아니면 내려받기. 만드는 중에는 그 버튼만 쉬고 알림 줄(role=status)에 안내한다
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { StoredReport } from "@/lib/llm/schema";
import { deliver, fileNameFor, renderCover, renderPerson } from "./captureImage";
import { personSections } from "./model";

type Busy = "cover" | number | null;

export function ImageSave({ content, byPerson }: { content: StoredReport; byPerson: Record<string, number> }) {
  const people = personSections(content.sections, byPerson);
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState("");
  const running = useRef(false);

  async function run(which: Exclude<Busy, null>, label: string) {
    if (running.current) return;
    running.current = true;
    setBusy(which);
    setMessage(`${label} 카드를 만드는 중…`);
    try {
      const blob = which === "cover" ? await renderCover() : await renderPerson(which);
      const result = await deliver(blob, fileNameFor(label));
      setMessage(result === "downloaded" ? `${label} 카드를 저장했어요.` : result === "shared" ? `${label} 카드를 공유했어요.` : "");
    } catch {
      setMessage("이미지를 만들지 못했어요. 한 번 더 눌러 주세요.");
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="image-save-title" className="grid gap-3">
      {/* 제목(h2)이 아니라 이름표다: 리포트 화면의 제목 수(e2e)는 리포트 글만 센다 */}
      <p id="image-save-title" className="text-[1.125rem] leading-tight font-bold">
        이미지로 저장
      </p>
      <p className="text-base text-ink-soft">카드를 사진으로 저장해 단톡방에 올려 보세요. 휴대폰에서는 바로 공유할 수 있어요.</p>
      <ul role="list" className="flex flex-wrap gap-2">
        <li>
          <Button type="button" variant="outline" disabled={busy !== null} aria-busy={busy === "cover"} onClick={() => run("cover", "표지")}>
            표지
          </Button>
        </li>
        {people.map((p, n) => (
          <li key={p.name} className="min-w-0">
            <Button
              type="button"
              variant="outline"
              className="max-w-full"
              disabled={busy !== null}
              aria-busy={busy === n}
              onClick={() => run(n, p.name)}
            >
              <span className="truncate">{p.name}</span>
            </Button>
          </li>
        ))}
      </ul>
      <p role="status" aria-live="polite" className="min-h-6 text-base text-ink-soft">
        {message}
      </p>
    </section>
  );
}
