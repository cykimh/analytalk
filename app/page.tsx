import { headers } from "next/headers";
import Link from "next/link";
import { InAppBanner } from "@/components/upload/InAppBanner";
import { InviteForm } from "@/components/upload/InviteForm";
import { AdminLink } from "@/components/admin/AdminLink";
import { TipJar } from "@/components/home/TipJar";
import { RecentSeries } from "@/components/upload/RecentSeries";
import { buttonVariants } from "@/components/ui/button";
import { isKakaoInApp } from "@/lib/client/inapp";
import { tipSettings } from "@/lib/server/tip";
import { currentViewer } from "@/lib/server/viewer";

// 쿠키가 없으면 초대 코드, 있으면 [대화 올리기]와 이 브라우저에서 만든 연재 목록. 그 아래에 [데모 리포트 보기](/demo, 누구나)
// v3.2(PC): lg(1024px~)에서는 왼쪽에 이름·소개, 오른쪽에 카드 칸(휴대폰 순서는 그대로 위 → 아래)
// v3.5: 관리자 코드 세션이면 맨 아래에 작은 [관리자 화면] 링크(관리자에게만)
// v3.6: [데모 리포트 보기] 아래에 후원 카드(누구에게나). 송금 링크·계좌가 env에 없으면 카드가 없다
export default async function Home() {
  const [viewer, ua] = await Promise.all([currentViewer(), headers().then((h) => h.get("user-agent") ?? "")]);
  const invited = viewer !== null;
  const tip = tipSettings();
  return (
    <main className="mx-auto grid min-h-svh w-full max-w-md content-center gap-6 px-4 py-10 lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-center lg:gap-16 lg:px-8">
      <header className="grid gap-2 lg:gap-4">
        <h1 className="text-[2rem] leading-tight font-bold tracking-tight lg:text-[3rem]">analytalk</h1>
        <p className="text-base leading-relaxed text-muted-foreground lg:max-w-[28rem] lg:text-[1.125rem]">
          카톡 대화를 브라우저 안에서 읽어 통계를 보여 주고, 원하면 AI가 리포트로 써 드려요. 지인 초대로만 써요.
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
          <section className="paper-sheet grid gap-3 bg-sheet p-5">
            <InviteForm />
          </section>
        )}
        {/* v2.8: 초대 코드 없이 보는 데모(가짜 대화로 만든 리포트) */}
        <Link href="/demo" className={buttonVariants({ variant: "outline", size: "lg", className: "border-ink/25 bg-sheet" })}>
          데모 리포트 보기
        </Link>
        {tip && <TipJar {...tip} />}
        <Link
          href="/about"
          className="inline-flex min-h-11 items-center justify-self-center text-base text-muted-foreground underline underline-offset-4"
        >
          무엇이 어디로 가나요?
        </Link>
        {viewer?.admin && <AdminLink className="justify-self-center" />}
      </div>
    </main>
  );
}
