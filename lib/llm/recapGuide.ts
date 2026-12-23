// AI 결산 장면(v4.5, 2026-12-23 사용자: "AI 결산장면 만들어줘"): 연말결산에 뜨는 올해의 사건·올해의 한마디·AI가 주는 상·내년 예언.
// 리포트를 쓰는 호출들과 같은 앞부분(system·데이터·스키마)을 쓰는 호출 하나가 더 쓴다. 캐시를 읽으므로 큰 방도 약 $0.15만 더 든다.
// 여기는 누구 대화에 쓰는지, 무엇을 몇 개·몇 자로 받는지, 이 호출의 지시만 둔다. 원문 확인은 validate.ts가 한다
import { buildRecap } from "@/lib/recap/build";
import type { ChatStats } from "@/lib/stats/compute";

/** 저장하는 개수. 사건·한마디는 원문 확인에서 빠질 것을 보고 몇 개 더 받는다(ask) */
export const RECAP_LIMITS = {
  events: { ask: 7, keep: 5 },
  lines: { ask: 5, keep: 3 },
  awards: 12,
  prophecies: 5,
} as const;

/** 글자 수 상한(코드 포인트). 휴대폰 화면 한 장에 크게 뜨는 글이라 짧다. 넘으면 그 항목을 뺀다 */
export const RECAP_CHARS = { eventTitle: 18, story: 90, line: 60, why: 60, awardName: 16, reason: 60, prophecy: 70 } as const;

/** 결산할 해의 메시지가 이보다 적으면 AI 장면을 만들지 않는다(사건 다섯을 고를 재료가 없다) */
export const RECAP_MIN_MESSAGES = 300;

/** 이 통계로 AI 결산 장면을 만들 해. 결산 화면이 그 해를 정하는 규칙(buildRecap)을 그대로 쓴다. 철이 아니거나 재료가 적으면 null */
export function aiRecapYear(stats: ChatStats): number | null {
  const recap = buildRecap(stats);
  return recap !== null && recap.total >= RECAP_MIN_MESSAGES ? recap.year : null;
}

/**
 * 상 개수: 말한 멤버마다 하나, 많아야 12개. 방에 잠깐 불려 온 게임·퀴즈 챗봇도 말한 사람으로 세어지므로 전체의 0.1%도 말하지 않은 이름은 세지 않는다
 * (2026-12-23 실측: 11명 가운데 셋이 메시지 3~25개짜리 챗봇이었고 셋 다 상을 받았다)
 */
export function awardCount(stats: Pick<ChatStats, "byPerson" | "total">): number {
  const speakers = Object.values(stats.byPerson).filter((n) => n > 0 && n >= stats.total * 0.001).length;
  return Math.min(RECAP_LIMITS.awards, Math.max(2, speakers));
}

/** 이 호출의 몫(지시의 뒷부분). awards는 상 개수(awardCount), pair는 1:1 */
export function recapGuide(year: number, awards: number, pair: boolean): string[] {
  const { events, lines, prophecies } = RECAP_LIMITS;
  const c = RECAP_CHARS;
  const room = pair ? "두 사람" : "이 방";
  return [
    `이 응답은 리포트 섹션이 아니라 ${year}년 연말결산 화면에 한 장씩 크게 뜨는 글(recap)이다. 리포트는 다른 응답이 쓴다.`,
    `재료: 날짜 헤더가 ${year}-로 시작하는 줄만 쓴다. 다른 해의 일은 사건·한마디·상의 근거로 쓰지 않는다. 한 해의 앞·가운데·뒤에서 고르게 고르고, 최근 몇 주에 몰리지 않는다.`,
    `글: 휴대폰 화면에 크게 뜨니 짧고 세게 쓴다. 칸마다 한 문장이다(글자 수를 넘으면 그 항목이 통째로 빠진다). {{stat:…}} 자리표시자·%·센 숫자(몇 번·몇 명·몇 위)는 쓰지 않는다. 이 말투의 시그니처 문구도 쓰지 않는다.`,
    `웃고 넘길 수 있는 것만 고른다. 장례·질병·사고·이별·이혼·해고·빚·가정사처럼 당사자가 결산 화면에서 다시 보고 싶지 않을 일과 말은 고르지 않는다.`,
    `- events 「올해의 사건」: ${room}에서 크게 떠들썩했던 일 ${events.ask}개를 큰 것부터. 여럿이 함께 떠든 일이 먼저고, 서로 다른 날의 다른 일이어야 한다. title은 사건 이름(${c.eventTitle}자 이하, 예: 치킨 배달 실종 사건. 이 예를 옮기지 않는다). story는 무슨 일이었는지 한 문장(${c.story}자 이하): 그날 줄에 적힌 것만 쓰고, 결말은 그 말이 적힌 줄이 있을 때만 쓴다. msg_id·quote는 그 일이 드러나는 메시지 하나와 그 본문을 글자 그대로 자른 것(${c.line}자 이하).`,
    `- lines 「올해의 한마디」: ${room}의 ${year}년을 한마디로 보여 주는 실제 말 ${lines.ask}개를 좋은 것부터. 앞뒤를 몰라도 웃기거나 그 사람다운 말, 모두가 크게 반응한 말이다. 인사·대답·링크·뉴스 옮긴 글은 고르지 않는다. quote는 한 메시지 본문을 글자 그대로 자른 것(${c.line}자 이하), why는 뽑은 까닭 한 문장(${c.why}자 이하).`,
    pair
      ? `- awards 「AI가 주는 상」: 두 사람에게 하나씩 ${awards}개. to는 받는 사람의 표시 이름, name은 상 이름(${c.awardName}자 이하, '…상'으로 끝낸다), reason은 그 사람이 ${year}년에 한 행동으로 쓴 시상 이유 한 문장(${c.reason}자 이하), msg_id·quote는 그 사람이 직접 보낸 메시지 가운데 이유가 되는 말.`
      : `- awards 「AI가 주는 상」: 말한 멤버 많은 순으로 한 사람에 하나씩 ${awards}개, 같은 사람에게 둘 주지 않는다. 게임·퀴즈·알림을 보내는 챗봇에게는 주지 않는다(그만큼 적게 쓴다). to는 받는 사람의 표시 이름, name은 상 이름(${c.awardName}자 이하, '…상'으로 끝낸다. 상마다 다르게 짓고 메시지 수·답장 속도처럼 통계로 주는 상은 만들지 않는다), reason은 그 사람이 ${year}년에 한 행동으로 쓴 시상 이유 한 문장(${c.reason}자 이하), msg_id·quote는 그 사람이 직접 보낸 메시지 가운데 이유가 되는 말.`,
    `- prophecies 「${year + 1}년 예언」: ${pair ? "두 사람 각자와 둘 사이(who는 group)" : `멤버 ${prophecies - 1}명과 방 전체(who는 group)`}에 하나씩, 많아야 ${prophecies}개. who는 표시 이름이나 group, text는 ${year}년의 버릇이 ${year + 1}년에 어디까지 갈지 뻔뻔하게 내다보는 한 문장(${c.prophecy}자 이하). 앞일이니 마음껏 지어내되 나쁜 일(사고·병·이별)은 예언하지 않는다. text 안에 who의 이름을 되풀이하지 않는다.`,
  ];
}
