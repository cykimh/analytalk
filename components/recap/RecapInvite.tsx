// 연말결산 안내 카드(v4.0): 공유 화면·데모의 리포트 위 바깥(퀴즈 안내 옆)과 대화 홈이 쓴다. 결산이 있을 때만 부르는 쪽이 그린다
import Link from "next/link";
import { Paper } from "@/components/scrap/Paper";
import { buttonVariants } from "@/components/ui/button";

export function RecapInvite({ href, title }: { href: string; title: string }) {
  return (
    <Paper as="aside" aria-label="연말결산" className="grid gap-3 px-5 py-4 lg:max-w-[44rem]">
      <p className="text-[1.125rem] font-bold">
        <span aria-hidden>🎉 </span>
        {title}
      </p>
      <p className="text-base">올해 메시지가 몇 개였는지, 가장 뜨거웠던 날과 올해의 수다왕은 누구인지 카드로 모았어요.</p>
      <Link href={href} className={buttonVariants({ className: "justify-self-start" })}>
        결산 보기
      </Link>
    </Paper>
  );
}
