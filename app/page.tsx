import { headers } from "next/headers";
import Link from "next/link";
import { InAppBanner } from "@/components/upload/InAppBanner";
import { InviteForm } from "@/components/upload/InviteForm";
import { AdminLink } from "@/components/admin/AdminLink";
import { TipLink } from "@/components/home/TipJar";
import { RecentSeries } from "@/components/upload/RecentSeries";
import { buttonVariants } from "@/components/ui/button";
import { isKakaoInApp } from "@/lib/client/inapp";
import { tipSettings } from "@/lib/server/tip";
import { currentViewer } from "@/lib/server/viewer";

// 쿠키가 없으면 초대 코드, 있으면 [대화 올리기]와 이 브라우저에서 만든 연재 목록.
// v3.6(2026-12-02 사용자): [데모 리포트 보기] 버튼은 뺐다(/demo는 안내 페이지·말투 단계의 링크로 남는다)
// v3.2(PC): lg(1024px~)에서는 왼쪽에 이름·소개, 오른쪽에 카드 칸(휴대폰 순서는 그대로 위 → 아래)
// v3.5: 관리자 코드 세션이면 맨 아래에 작은 [관리자 화면] 링크(관리자에게만)
// v3.6: 그 아래에 후원 카드(누구에게나). 카카오페이 송금 링크(TIP_URL)가 env에 없으면 카드가 없다
// v3.9(2026-12-03 사용자): 큰 카드는 리포트 화면 맨 아래로 옮기고, 여기는 안내 링크 아래 작은 [☕ 후원하기] 링크만(TipLink)
// v3.11(2026-12-03 사용자 "추천대로 진행"): 외부인이 재미를 모르고 나가지 않게 작은 링크 묶음 맨 앞에 [샘플 리포트 보기](/demo, 큰 버튼은 v3.6에 뺐다),
//   소개 아래에 /about의 안심 설명을 한 줄로(대화 파일은 브라우저 안, 보내는 본문은 가리고 서버에 저장하지 않는다. Anthropic 30일 보관 같은 자세한 것은 /about)
// v4.0(2026-12-22): 초대 코드가 없는 사람에게 [코드 없이 통계 보기](/try) 카드, 있는 사람에게는 작은 링크 [AI 없이 통계만 보기]
export default async function Home() {
  const [viewer, ua] = await Promise.all([currentViewer(), headers().then((h) => h.get("user-agent") ?? "")]);
  const invited = viewer !== null;
  const tip = tipSettings();
  return (
    <main className="mx-auto grid min-h-svh w-full max-w-md content-center gap-6 px-4 py-10 lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-center lg:gap-16 lg:px-8">
      <header className="grid gap-2 lg:gap-4">
        <h1 className="text-[2rem] leading-tight font-bold tracking-tight lg:text-[3rem]">analytalk</h1>
        <p className="text-base leading-relaxed text-muted-foreground lg:max-w-[28rem] lg:text-[1.125rem]">
          카톡 대화를 브라우저 안에서 읽어 통계와 연말결산을 보여 드려요. AI 리포트는 지인 초대로만 써요.
        </p>
        <p className="text-base leading-relaxed text-muted-foreground lg:max-w-[28rem]">
          🔒 대화 파일은 브라우저 밖으로 나가지 않아요. 리포트를 만들 때 보내는 본문은 전화번호·계좌 같은 걸 가리고, 서버에 저장하지 않아요.
        </p>
      </header>
      <div className="grid min-w-0 gap-6">
        {isKakaoInApp(ua) && <InAppBanner />}
        {invited ? (
          <>
            <section className="paper-sheet grid gap-3 bg-sheet p-5">
              <Link href="/new" className={buttonVariants({ size: "lg" })}>
                대화 올리기
              </Link>
            </section>
            <RecentSeries />
          </>
        ) : (
          <>
            <section className="paper-sheet grid gap-3 bg-sheet p-5">
              <InviteForm />
            </section>
            <section className="paper-sheet grid gap-3 bg-sheet p-5">
              <p className="text-base">초대 코드가 없어도 통계와 연말결산은 바로 볼 수 있어요.</p>
              <Link href="/try" className={buttonVariants({ variant: "outline", size: "lg" })}>
                코드 없이 통계 보기
              </Link>
            </section>
          </>
        )}
        <div className="grid min-w-0 justify-items-center">
          {invited && (
            <Link href="/try" className="inline-flex min-h-11 items-center text-base text-muted-foreground underline underline-offset-4">
              AI 없이 통계만 보기
            </Link>
          )}
          <Link href="/demo" className="inline-flex min-h-11 items-center text-base text-muted-foreground underline underline-offset-4">
            샘플 리포트 보기
          </Link>
          <Link href="/about" className="inline-flex min-h-11 items-center text-base text-muted-foreground underline underline-offset-4">
            무엇이 어디로 가나요?
          </Link>
          {tip && <TipLink {...tip} />}
        </div>
        {viewer?.admin && <AdminLink className="justify-self-center" />}
      </div>
    </main>
  );
}
