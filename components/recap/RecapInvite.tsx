// 연말결산 안내 카드(v4.0): 공유 화면·데모의 리포트 위 바깥(퀴즈 안내 옆)과 대화 홈이 쓴다. 결산이 있을 때만 부르는 쪽이 그린다.
// v4.1: 넘겨 보는 결산(RecapDeck)의 표지와 같은 색이라, 이 카드만 스크랩북이 아니라 어두운 잉크 바탕이다(움직임은 없다)
import Link from "next/link";

const COLORS = ["#5b8cff", "#22d3a6", "#ffd84d", "#ff5fa2"] as const;

/** title: "2026 우리 방 결산"(lib/recap/build의 recapTitle). main이면(v4.3 결산만 만든 대화 홈) 이 카드가 화면의 표지라 제목이 h1이다 */
export function RecapInvite({ href, title, main = false }: { href: string; title: string; main?: boolean }) {
  const [year, ...rest] = title.split(" ");
  const Box = main ? "section" : "aside";
  const Title = main ? "h1" : "p";
  return (
    <Box aria-label="연말결산" className="relative grid gap-3 overflow-hidden rounded-xl bg-[#0b1020] px-5 pt-5 pb-5 text-white lg:max-w-[44rem]">
      <span aria-hidden className="absolute top-5 right-4 rotate-6 rounded-[1.1rem_1.1rem_0.25rem_1.1rem] bg-[#ff5fa2] px-3 py-1 text-[1.125rem] font-bold text-[#0b1020]">
        ㅋㅋㅋ
      </span>
      <Title className="font-bold tracking-tight">
        <span className="sr-only">{title}</span>
        <span aria-hidden className="block text-[3.5rem] leading-none">
          {[...year].map((d, i) => (
            <span key={i} style={{ color: COLORS[i % COLORS.length] }}>
              {d}
            </span>
          ))}
        </span>
        <span aria-hidden className="mt-1 block text-[1.5rem] leading-tight">
          {rest.join(" ")}
        </span>
      </Title>
      <p className="text-base">몇 개나 떠들었는지, 올해의 수다왕은 누구인지 화면을 넘기며 볼 수 있어요.</p>
      <Link
        href={href}
        className="inline-flex h-12 items-center justify-self-start rounded-full bg-[#ffd84d] px-5 text-[1.0625rem] font-bold text-[#0b1020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        결산 보기
      </Link>
    </Box>
  );
}
