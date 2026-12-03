// 후원 카드(v3.6, 2026-12-02 사용자: "건당 생성 비용이 2~3달러 든다고 2천 원씩만 주면 감사하겠다고 비는 문구",
// 이어서 "커피 문구·계좌가 아니라 Buy Me a Coffee 같은 것" → 카카오페이 송금 버튼 하나). 링크는 서버가 Vercel env에서 읽어 넘긴다(lib/server/tip).
// 보내지 않아도 똑같이 쓴다. 금액은 송금 화면에서 보내는 사람이 고른다.
// 비용 문구 1~3달러(2026-12-02 운영 실측, report-22 설정: 작은 방 1.1만 개 $0.89 ~ 큰 방 $2.91). 2026-12-02 사용자: 감사·"서버가 덜 울어요" 문구는 뺐다
// v3.9(2026-12-03 사용자 "이대로 만들기"): 카드는 리포트를 다 읽은 화면 맨 아래에 두고, 처음 화면에는 작은 링크(TipLink)만.
//   휴대폰(손가락)은 카카오페이 버튼, 마우스 화면(PC)은 같은 링크의 QR(PC에서는 송금 링크가 열리지 않는다)
// 서버 컴포넌트다(QR은 서버가 그린 경로를 받는다). 클라이언트 화면에는 만든 요소를 넘긴다(ReportReader의 tip)
import { Highlight } from "@/components/scrap/Highlight";
import type { TipQr, TipSettings } from "@/lib/server/tip";
import { cn } from "@/lib/utils";

/** 바깥 여백(조용한 칸). QR 규격은 4칸 */
const QUIET = 4;

function TipQrCode({ qr }: { qr: TipQr }) {
  const side = qr.size + QUIET * 2;
  return (
    <svg
      role="img"
      aria-label="카카오페이 송금 QR 코드"
      viewBox={`${-QUIET} ${-QUIET} ${side} ${side}`}
      shapeRendering="crispEdges"
      className="size-36 shrink-0 rounded-md border border-ink/15"
    >
      <rect x={-QUIET} y={-QUIET} width={side} height={side} fill="#ffffff" />
      <path d={qr.path} fill="#000000" />
    </svg>
  );
}

export function TipJar({ url, qr, lead }: TipSettings & { /** 비용 안내 첫 문장(화면마다 다르다) */ lead: string }) {
  return (
    <section aria-labelledby="tip-title" className="paper-sheet grid w-full max-w-xl min-w-0 gap-3 bg-sheet p-5">
      <h2 id="tip-title" className="text-[1.25rem] leading-snug font-bold tracking-tight">
        🙏 <Highlight>2천 원만</Highlight> 후원해 주세요
      </h2>
      <p className="text-base leading-relaxed">{lead} 재밌게 보셨다면 딱 2천 원만 보내 주세요.</p>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-kakaopay px-5 text-base font-bold text-ink pointer-fine:hidden",
          "hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
        )}
      >
        카카오페이로 2천 원 보내기
      </a>
      <div className="hidden items-center gap-4 pointer-fine:flex">
        <TipQrCode qr={qr} />
        <p className="text-base leading-relaxed">휴대폰 카메라나 카카오톡 스캐너로 찍으면 카카오페이 송금 화면이 열려요.</p>
      </div>
      <p className="text-base text-muted-foreground">안 보내셔도 똑같이 쓸 수 있어요.</p>
    </section>
  );
}

/** 리포트 화면의 비용 안내 */
export const TIP_LEAD_REPORT = "이 리포트를 쓰는 데 AI 비용이 1~3달러 들었어요.";
/** 처음 화면(작은 링크를 펼친 카드)의 비용 안내 */
export const TIP_LEAD_HOME = "리포트 한 편을 만들 때마다 AI 비용이 1~3달러씩 나가요.";

const SMALL_LINK = "inline-flex min-h-11 items-center gap-1.5 text-base text-muted-foreground underline underline-offset-4";

/**
 * 처음 화면의 작은 후원 링크(v3.9). 가치를 보기 전(초대 코드도 없는 첫 방문)에 큰 카드로 조르지 않는다.
 * 휴대폰은 누르면 바로 카카오페이, PC는 눌러 펼치면 QR 카드(details: 스크립트 없이 열고 닫는다)
 */
export function TipLink(tip: TipSettings) {
  return (
    <>
      <a href={tip.url} target="_blank" rel="noopener noreferrer" className={cn(SMALL_LINK, "pointer-fine:hidden")}>
        <span aria-hidden="true">☕</span>후원하기
      </a>
      <details className="hidden w-full min-w-0 pointer-fine:block">
        <summary className={cn(SMALL_LINK, "mx-auto flex w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
          <span aria-hidden="true">☕</span>후원하기
        </summary>
        <div className="mt-3">
          <TipJar {...tip} lead={TIP_LEAD_HOME} />
        </div>
      </details>
    </>
  );
}
