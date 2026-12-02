// 처음 화면의 후원 카드(v3.6, 2026-12-02 사용자: "건당 생성 비용이 2~3달러 든다고 2천 원씩만 주면 감사하겠다고 비는 문구",
// 이어서 "커피 문구·계좌가 아니라 Buy Me a Coffee 같은 것" → 카카오페이 송금 버튼 하나). 링크는 서버가 Vercel env에서 읽어 넘긴다(lib/server/tip).
// 보내지 않아도 똑같이 쓴다. 금액은 송금 화면에서 보내는 사람이 고른다.
// 비용 문구 1~3달러(2026-12-02 운영 실측, report-22 설정: 작은 방 1.1만 개 $0.89 ~ 큰 방 $2.91). 2026-12-02 사용자: 감사·"서버가 덜 울어요" 문구는 뺐다
import { Highlight } from "@/components/scrap/Highlight";
import { cn } from "@/lib/utils";
import type { TipSettings } from "@/lib/server/tip";

export function TipJar({ url }: TipSettings) {
  return (
    <section aria-labelledby="tip-title" className="paper-sheet grid min-w-0 gap-3 bg-sheet p-5">
      <h2 id="tip-title" className="text-[1.25rem] leading-snug font-bold tracking-tight">
        🙏 <Highlight>2천 원만</Highlight> 후원해 주세요
      </h2>
      <p className="text-base leading-relaxed">
        리포트 한 편을 만들 때마다 AI 비용이 1~3달러씩 나가요. 재밌게 보셨다면 딱 2천 원만 보내 주세요.
      </p>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-kakaopay px-5 text-base font-bold text-ink",
          "hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
        )}
      >
        카카오페이로 2천 원 보내기
      </a>
      <p className="text-base text-muted-foreground">안 보내셔도 똑같이 쓸 수 있어요.</p>
    </section>
  );
}
