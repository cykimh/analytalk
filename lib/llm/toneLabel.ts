// 저장된 말투 키를 화면 이름으로(v3.6). 모르는 키면 "AI 리포트".
// 새 말투를 넣은 뒤 앱만 예전 판으로 되돌려도 그 말투로 만든 리포트의 표지·공유·OG 이미지·내 연재가 깨지지 않게,
// 저장된 리포트를 그리는 화면은 TONES[tone]을 바로 읽지 않고 이것을 쓴다
// v3.12: 방 종류(concept)를 알면 함께 넘긴다(애정은 개인톡이면 연애 상담사). 모르면 말투 기본 이름
import { type Concept, type Tone, TONES, toneLabelFor } from "./concepts";

export const toneLabel = (tone: string, concept?: Concept | string): string =>
  !Object.hasOwn(TONES, tone) ? "AI 리포트" : concept === "couple" || concept === "group" ? toneLabelFor(tone as Tone, concept) : TONES[tone as Tone].label;
