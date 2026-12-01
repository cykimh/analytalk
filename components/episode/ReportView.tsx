// 리포트 한 편: 표지 카드(킥커·헤드라인·dek·스티커) → (있으면) 폴라로이드 → 섹션 카드(아이콘 스티커·제목·문단마다 그 문단이 처음 쓴 근거 말풍선).
// v2.4: 섹션은 세 부분(종합 → 멤버별 → 마무리, groupStages)으로 묶고 부분마다 작은 머리말을 단다. 사람 섹션이 없는 리포트는 머리말 없이 그린다.
// 킥커에 'AI 생성, 재미·참고용'을 단다. 모든 글은 React 텍스트 노드로만 그린다. 모델이 쓴 글은 모두 StatText로 그려
// {{stat:경로}}를 통계 값으로 채운다. 채운 뒤 빈 헤드라인은 fallbackTitle로, 빈 dek는 그리지 않는다.
// 띄어 쓰지 않은 긴 글(ㅋ 줄, 붙여 쓴 문장)은 keep-all에서 끊을 곳이 없는 한 단어다. 글이 든 grid는 grid-cols-1(minmax(0,1fr))로
// 칸이 그 단어 폭만큼 넓어지지 않게 하고, 모델이 쓴 글은 wrap-anywhere로 카드 폭에서 줄을 바꾼다(DESIGN.md 레이아웃)
// v2.8: 폴라로이드 다음에 하이라이트 한 줄 카드(통계 + 케미 온도)를, 사람 섹션(about이 참여자)의 제목 아래에 칩(ㅋ 유형, v3.3 🏆 별명)을 그린다. 칩은 그 사람의 첫 섹션에만 단다. 예전 리포트(케미 온도 없음)는 통계로 만든 카드·ㅋ 유형만 보인다.
// v2.9: 하이라이트 다음에 '누가 더 ___?' 칭호, 사람 섹션 끝에 페르소나 카드, 마무리 부분 앞에 관계 카드, 리포트 끝에 숫자 부록(읽씹·버릇·단어).
// 칭호·부록은 통계로 만들고(예전 통계에 없는 칸은 빠진다) 페르소나·관계 카드는 검증을 거친 AI 글이다(예전 리포트에는 없다)
// v3.4: 섹션 카드마다 id(sectionAnchor)를 달아 표지 이름 칩(CoverStickers targets)이 그 사람 분석 카드로 바로 간다. 1:1 칭호 막대는 사람 색(personColor).
// v3.2(PC): lg(1024px~)에서 두 칸이다. 표지는 두 칸을 가로지르고, 왼쪽 칸에 폴라로이드 → 부분들 → 관계 → 부록, 오른쪽 옆 칸에 하이라이트·칭호.
// 문서 순서(= 휴대폰 순서: 표지 → 폴라로이드 → 하이라이트·칭호 → 부분들 → 부록)는 그대로 두고, 옆 칸만 grid-row로 2행부터 왼쪽 칸 줄 수만큼 걸친다
import { Fragment, type ReactNode } from "react";
import { Highlight } from "@/components/scrap/Highlight";
import { Paper } from "@/components/scrap/Paper";
import { ChatRoom } from "@/components/scrap/ChatBubble";
import { Sticker } from "@/components/scrap/Sticker";
import { alternate, highlightAt, tapeAt } from "@/components/scrap/tilt";
import { HighlightCards } from "@/components/stats/HighlightCards";
import { hasStatAppendix, StatAppendix } from "@/components/stats/StatAppendix";
import { TitleCards } from "@/components/stats/TitleCards";
import { personColor } from "@/components/stats/charts";
import { hasStatText } from "@/lib/episode/statText";
import type { StoredReport } from "@/lib/llm/schema";
import type { ChatStats } from "@/lib/stats/compute";
import { highlightCards } from "@/lib/stats/highlights";
import { LAUGH_TYPE_HINT, LAUGH_TYPE_LABEL, laughType } from "@/lib/stats/laughType";
import { titleCards } from "@/lib/stats/titles";
import { cn } from "@/lib/utils";
import { Evidence } from "./Evidence";
import { groupStages, personSections, placeEvidence, sectionAnchor, STAGE_LABEL, titleName } from "./model";
import { PersonaCard } from "./PersonaCard";
import { RelationshipCard } from "./RelationshipCard";
import { StatText } from "./StatText";

/** PC 옆 칸이 2행부터 걸치는 줄 수(왼쪽 칸: 폴라로이드 1 + 부분 3 + 관계 1 + 부록 1 = 최대 6). Tailwind가 읽게 글자 그대로 둔다 */
const SIDE_ROWS = [
  "lg:row-start-2",
  "lg:[grid-row:2/span_1]",
  "lg:[grid-row:2/span_2]",
  "lg:[grid-row:2/span_3]",
  "lg:[grid-row:2/span_4]",
  "lg:[grid-row:2/span_5]",
  "lg:[grid-row:2/span_6]",
] as const;

/** PC 왼쪽 칸에 놓는 것(옆 칸 옆으로 차례로 쌓인다) */
const MAIN = "min-w-0 lg:col-start-1";

export function ReportView({
  content,
  stats,
  kicker,
  fallbackTitle,
  stickers,
  snapshot,
}: {
  content: StoredReport;
  stats: ChatStats;
  /** 표지 맨 위 한 줄(제목 종류 · AI 고지) */
  kicker: string;
  /** 채운 뒤 헤드라인이 비었을 때 */
  fallbackTitle: string;
  /** 표지 카드 아래쪽 스티커 줄(CoverStickers) */
  stickers?: ReactNode;
  /** 표지 다음, 섹션 앞(KpiPolaroids) */
  snapshot?: ReactNode;
}) {
  const stages = groupStages(content.sections);
  // 부분이 둘 이상일 때만 머리말을 단다(사람 섹션이 없는 예전·짧은 리포트는 그대로)
  const labeled = stages.length > 1;
  const highlights = highlightCards(stats, { chemistry: content.chemistry });
  const pair = Object.keys(stats.byPerson).length === 2;
  // 관계 카드는 마무리 부분 바로 앞(마무리가 없으면 맨 끝 부분 뒤)에 둔다
  const relationAt = stages.findIndex((g) => g.stage === "outro");
  const relationship = content.relationship ? (
    <div className={MAIN}>
      <RelationshipCard relationship={content.relationship} stats={stats} pair={pair} color={highlightAt(content.sections.length + 1)} />
    </div>
  ) : null;
  const titles = titleCards(stats);
  const hasSide = highlights.length + titles.length > 0;
  const appendix = hasStatAppendix(stats);
  const mainRows = (snapshot ? 1 : 0) + stages.length + (relationship ? 1 : 0) + (appendix ? 1 : 0);
  // 사람마다 첫 섹션(리포트 전체 순서)에만 칩을 단다(같은 사람을 두 섹션에 쓴 경우). 이미지 저장 버튼도 같은 섹션을 가리킨다
  const people = personSections(content.sections, stats.byPerson);
  const chipAt = new Map(people.map((p, n) => [p.index, n]));
  return (
    <article
      className={cn(
        "grid min-w-0 grid-cols-1 gap-8",
        // 옆 칸이 없으면(아주 예전 통계) 글이 너무 길게 늘어나지 않게 가운데 한 줄로
        hasSide ? "lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-x-10" : "lg:mx-auto lg:w-full lg:max-w-[760px]",
      )}
    >
      <Paper
        as="header"
        tilt="left"
        tape={tapeAt(0)}
        data-capture="cover-card"
        className={cn("grid grid-cols-1 gap-3 px-5 pt-7 pb-5 md:px-8 md:pt-9 md:pb-7", hasSide && "lg:col-span-2")}
      >
        <p className="text-[0.8125rem] text-ink-soft">{kicker}</p>
        <h1 className="max-w-[44rem] text-[1.75rem] leading-[1.2] font-bold wrap-anywhere tracking-tight md:text-[2rem] lg:text-[2.25rem]">
          <Highlight color={highlightAt(0)}>
            {hasStatText(content.headline, stats) ? <StatText text={content.headline} stats={stats} /> : fallbackTitle}
          </Highlight>
        </h1>
        {hasStatText(content.dek, stats) && (
          <p className="max-w-[44rem] text-[1.0625rem] leading-relaxed text-ink-soft wrap-anywhere md:text-[1.125rem]">
            <StatText text={content.dek} stats={stats} />
          </p>
        )}
        {stickers && <div className="pt-1">{stickers}</div>}
      </Paper>

      {snapshot && (
        <div data-capture="cover-snapshot" className={MAIN}>
          {snapshot}
        </div>
      )}

      {hasSide && (
        // PC: 바깥 칸은 왼쪽 칸 줄 수만큼 늘어나고, 안쪽은 그 바닥에 붙인 채 sticky bottom이라
        // 처음에는 칸 맨 위에 있다가 스크롤해서 안쪽 바닥이 화면 바닥에 닿으면 거기 머문다(바깥 칸 위로는 올라가지 않는다).
        // 안쪽 최소 높이를 화면 높이로 둬서, 내용이 화면보다 짧으면 위쪽(top 24px 근처)에 붙어 따라온다
        <div className={cn("min-w-0 lg:col-start-2 lg:flex lg:flex-col lg:justify-end", SIDE_ROWS[Math.min(mainRows, 6)])}>
          <div className="grid min-w-0 grid-cols-1 content-start gap-8 lg:sticky lg:bottom-6 lg:min-h-[calc(100svh-3rem)]">
            <div data-capture="cover-highlights" className="min-w-0 empty:hidden">
              <HighlightCards cards={highlights} stats={stats} />
            </div>
            <TitleCards cards={titles} colorOf={personColor(stats)} />
          </div>
        </div>
      )}

      {stages.map(({ stage, sections }, gi) => (
        <Fragment key={stage}>
          {gi === relationAt && relationship}
          <div
            role={labeled ? "group" : undefined}
            aria-labelledby={labeled ? `report-stage-${stage}` : undefined}
            className={cn("grid grid-cols-1 gap-3", MAIN)}
          >
            {labeled && (
              <p id={`report-stage-${stage}`} className="flex items-center gap-3 px-1 text-[0.875rem] font-bold text-ink-soft">
                {STAGE_LABEL[stage]}
                <span aria-hidden className="h-px flex-1 bg-ink/15" />
              </p>
            )}
            <div className="grid min-w-0 grid-cols-1 gap-8">
              {sections.map(({ section, index: si }) => {
                const name = titleName(section.title, section.about, stats.byPerson);
                return (
                <Paper
                  as="section"
                  key={`${si}-${section.title}`}
                  id={sectionAnchor(si)}
                  data-capture-person={chipAt.get(si)}
                  tilt={alternate(si + 1)}
                  calm
                  className="grid scroll-mt-4 grid-cols-1 gap-4 px-5 pt-7 pb-6 md:px-8 md:pt-8 md:pb-7"
                >
                  <h2 className="flex min-w-0 items-start gap-2 text-[1.25rem] leading-tight font-bold wrap-anywhere tracking-tight">
                    <Sticker aria-hidden index={si} className="mt-0.5 shrink-0 px-1.5 font-sans text-lg leading-none">
                      {section.icon}
                    </Sticker>
                    {/* flex-1: 글자 폭에 딱 맞춘 폭이면 이미지 저장 때 글꼴이 조금만 달라도 줄이 바뀌어 겹친다 */}
                    <span className="min-w-0 flex-1">
                      <Highlight color={highlightAt(si + 1)}>
                        {/* v3.4.5: AI가 제목에 이름을 안 넣었으면 앞에 붙인다(누구 이야기인지 제목만 봐도 알게) */}
                        {name !== null && <>{name} · </>}
                        <StatText text={section.title} stats={stats} />
                      </Highlight>
                    </span>
                  </h2>
                  <PersonChips name={chipAt.has(si) ? section.about : null} title={section.persona?.title} stats={stats} />
                  {placeEvidence(section).map(({ paragraph: p, evidence }, pi) => (
                    <Fragment key={`${pi}-${p?.key ?? "rest"}`}>
                      {p && (
                        <p className="text-[1.0625rem] leading-[1.8] wrap-anywhere">
                          <StatText text={p.text} stats={stats} />
                        </p>
                      )}
                      {/* 한 문단의 근거는 카톡 대화방처럼 한 판에 쌓는다 */}
                      {evidence.length > 0 && (
                        <ChatRoom>
                          {evidence.map(({ e }) => (
                            <Evidence key={e.id} sender={e.sender} at={e.at} quote={e.quote} />
                          ))}
                        </ChatRoom>
                      )}
                    </Fragment>
                  ))}
                  {section.persona && chipAt.has(si) && <PersonaCard name={section.about} persona={section.persona} stats={stats} />}
                </Paper>
                );
              })}
            </div>
          </div>
        </Fragment>
      ))}
      {relationAt < 0 && relationship}

      {appendix && (
        <div className={MAIN}>
          <StatAppendix stats={stats} />
        </div>
      )}
    </article>
  );
}

/**
 * 사람 섹션 제목 아래의 칩 줄(v2.8, v3.3): ㅋ 유형(통계, 데이터가 모자라면 없음) 옆에 🏆 별명 칩(페르소나 title, 검증을 거친 AI 글. 예전 리포트에는 없다).
 * 칩은 한 색(Sticker 기본)이다. 둘 다 없으면 그리지 않는다
 */
function PersonChips({ name, title, stats }: { name: string | null; title?: string; stats: ChatStats }) {
  if (name === null) return null;
  const laugh = laughType(stats.laughLength[name], stats.byPerson[name] ?? 0);
  const nick = title !== undefined && hasStatText(title, stats) ? title : null;
  if (laugh === null && nick === null) return null;
  return (
    <div className="-mt-1 grid min-w-0 grid-cols-1 gap-2">
      <ul role="list" aria-label={`${name}의 유형`} className="flex min-w-0 flex-wrap items-center gap-1.5">
        {laugh && (
          <li className="min-w-0">
            <Sticker title={LAUGH_TYPE_HINT[laugh]}>ㅋ {LAUGH_TYPE_LABEL[laugh]}</Sticker>
          </li>
        )}
        {nick && (
          <li className="min-w-0">
            <Sticker title="다봄이 붙인 별명">
              <span aria-hidden>🏆 </span>
              <StatText text={nick} stats={stats} />
            </Sticker>
          </li>
        )}
      </ul>
    </div>
  );
}
