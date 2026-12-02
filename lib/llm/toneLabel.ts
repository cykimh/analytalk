// 저장된 말투 키를 화면 이름으로(v3.6). 모르는 키면 "AI 리포트".
// 새 말투를 넣은 뒤 앱만 예전 판으로 되돌려도 그 말투로 만든 리포트의 표지·공유·OG 이미지·내 연재가 깨지지 않게,
// 저장된 리포트를 그리는 화면은 TONES[tone]을 바로 읽지 않고 이것을 쓴다
import { type Tone, TONES } from "./concepts";

export const toneLabel = (tone: string): string => (Object.hasOwn(TONES, tone) ? TONES[tone as Tone].label : "AI 리포트");
