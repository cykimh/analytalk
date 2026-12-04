// 분석 컨셉(방 종류)과 말투(v2 설계 G7, v2.2). 컨셉 선택 화면·리포트 지시·검증이 같이 쓴다.
// v2.2: 리포트 구성(part)은 말투가 정한다. 말투마다 그 컨셉의 형식(잔소리 카드, 상담 일지, 예능 중계…)으로 구성이 다르고,
// 방 종류(컨셉)는 무엇을 소재로 쓸지만 정한다.
// v2.3: '다정한 상담 선생님'과 '담임의 생활기록부'가 겹쳐서 warm 하나('담임 선생님')로 합쳤다. record는 고르기 화면·새 요청에서 빠지고
// 예전 행(DB check·최근 목록·저장된 리포트)을 읽으려고 키·라벨·구성만 남는다.
// v2.4: 모든 말투가 인트로 종합 → 개인별 → 마무리 뼈대를 쓴다(Stage). 말투는 각 자리의 제목·목소리·형식을 정한다.
// v3.4: 잔소리보다 센 팩트 폭행 말투 roast를 더했다(2026-12-01 사용자: "래퍼나 비평가나 안티 느낌으로 팩트폭행").
//   디스 래퍼 → 욕쟁이 할머니 → 쌍욕하는 상사를 거쳐 같은 날 "쌍욕하는 감독"(스포츠 팀 감독)으로 정했다. 키(roast·roast_*)는 래퍼 때 저장된 리포트 때문에 그대로 둔다
// v3.7(2026-12-02 사용자: "위로부터 쌍욕까지 매운맛 강도로 선택"): 고르기 화면은 말투 대신 맵기 5단계(SPICE_LADDER)다.
//   단계마다 말투 하나: 위로=warm, 순한맛=show, 보통맛=fact(기본), 매운맛=spicy(새로, 팩폭하는 친구), 쌍욕=roast.
//   docu·detective는 고르기 화면에서만 빠지고 서버는 계속 받는다(PICKABLE_TONES: 배포 사이 예전 화면·재시도 페이로드·평가 스크립트)
// v3.10(2026-12-03 사용자: "맵기 말고 위로·중계·잔소리·매운맛·쌍욕으로, 추가로 애정"): 고르기 화면은 말투 6단계(TONE_LADDER)다.
//   단계 이름을 맛에서 말투 이름으로 바꾸고(순한맛 → 중계, 보통맛 → 잔소리), 맨 위에 애정=love(팬클럽 회장)를 더했다.
//   고르기·확인 화면 줄의 인물은 단계 이름과 겹치지 않게 줄인 LADDER_WHO, 표지·공유·OG는 그대로 TONES[tone].label
// v3.12(2026-12-04 사용자: "애정인데 연애 상담사는 없나?" → "A로 진행"): 애정은 방 종류마다 인물이 다르다. 개인톡(연애·썸)은 연애 상담사,
//   단톡은 팬클럽 회장. 단톡에 연애 상담을 붙이면 멤버를 커플로 엮게 된다(같은 성별 친구면 성적 지향 추측 금지에 걸린다).
//   말투 키(love)·구성 키(love_*)는 같고, 이름(toneLabelFor·ladderWho)과 지시(prompt.ts LOVE_COUPLE_GUIDE)만 방 종류로 갈린다
// v3.13(2026-12-04 사용자: "주책맞은 아줌마 말투 스타일도 넣었으면 좋겠어"): 주책=nosy(주책맞은 옆집 아줌마)를 중계와 잔소리 사이에 더했다.
//   이 방을 엿본 동네 아줌마가 감탄사·과장·오지랖으로 소문을 퍼뜨리듯 쓴다(욕 없음, 연애 엮기는 연애·썸 방에서만)

export type Concept = "group" | "couple";

export const CONCEPTS: Record<Concept, { title: string }> = {
  group: { title: "친구·가족 단톡방" },
  couple: { title: "연애·썸" },
};

/**
 * 저장된 리포트가 가질 수 있는 말투 전부. 모두 방 밖의 제3자가 바라본 컨셉이다(v2.1).
 * fact·warm·show는 예전 행·최근 목록과 호환하려고 키를 그대로 두고 뜻만 바꿨다. DB check·최근 목록 검사가 이 목록을 쓴다
 */
export const TONE_KEYS = ["fact", "warm", "show", "docu", "detective", "record", "roast", "spicy", "love", "nosy"] as const;
export type Tone = (typeof TONE_KEYS)[number];
/**
 * 새 리포트로 받는 말투(v2.3, v3.4 roast, v3.7 spicy, v3.10 love). 페이로드 검사(zod)·지시(TONE_GUIDES)·시그니처가 이 목록을 쓰고,
 * 새 요청에 record가 오면 400으로 거절한다. 고르기 화면에 보이는 것은 TONE_LADDER 여섯뿐이다(docu·detective는 받기만 한다)
 */
export const PICKABLE_TONES = ["fact", "roast", "warm", "show", "docu", "detective", "spicy", "love", "nosy"] as const;
export type PickableTone = (typeof PICKABLE_TONES)[number];
export const DEFAULT_TONE: PickableTone = "fact";

/**
 * 고르기 화면의 말투 6단계(v3.7 맵기 5단계 → v3.10). 순서가 화면 순서(사랑스러운 것 → 센 것)이고, 단계 이름(LADDER_NAME)과
 * 줄의 짧은 인물(LADDER_WHO)은 고르기·확인 화면에서만 쓴다. 표지·공유 제목·OG·내 연재는 인물 이름(TONES[tone].label)을 그대로 보인다
 * (공유 미리보기에 '쌍욕'만 덩그러니 보이지 않게)
 */
export const TONE_LADDER = ["love", "warm", "show", "nosy", "fact", "spicy", "roast"] as const satisfies readonly PickableTone[];
export type LadderTone = (typeof TONE_LADDER)[number];
export const LADDER_NAME: Record<LadderTone, string> = { love: "애정", warm: "위로", show: "중계", nosy: "주책", fact: "잔소리", spicy: "매운맛", roast: "쌍욕" };
/** 고르기·확인 화면 줄의 인물(단계 이름과 겹치는 말은 뺀다: '중계 · 예능 MC 중계' → '중계 · 예능 MC') */
export const LADDER_WHO: Record<LadderTone, string> = {
  love: "팬클럽 회장",
  warm: "담임 선생님",
  show: "예능 MC",
  nosy: "옆집 아줌마",
  fact: "오랜 친구",
  spicy: "팩폭하는 친구",
  roast: "감독",
};
/** v3.12 개인톡(연애·썸)의 애정 인물 */
export const LOVE_COUPLE_LABEL = "연애 상담사";
/** 고르기·확인 화면 줄의 짧은 인물(방 종류까지 본다: 애정은 개인톡이면 연애 상담사) */
export const ladderWho = (tone: LadderTone, concept: Concept): string => (tone === "love" && concept === "couple" ? LOVE_COUPLE_LABEL : LADDER_WHO[tone]);

/**
 * 구성의 자리(v2.4). 모든 말투가 같은 뼈대를 쓴다: 인트로 종합(intro, 섹션 1~2개) → 개인별(people: 상위 멤버마다 섹션 하나,
 * others: 그 밖의 멤버를 섹션 하나에 한 문단씩) → 마무리(outro, 섹션 1~2개). 말투는 각 자리의 제목·목소리·형식을 정한다
 */
export type Stage = "intro" | "people" | "others" | "outro";

/**
 * 말투별 리포트 구성(v2.4). 섹션의 part가 이 키다. 키는 말투끼리 겹치지 않는다(평가의 구성별 삭제율이 섞이지 않게).
 * 배열 순서가 리포트 순서이고 stage 순서(intro → people → others → outro)를 따른다(prompt.test가 확인한다).
 * 예전 행과 평가 기록이 이어지게 v2.3까지 쓰던 키는 되도록 그대로 두고 자리·제목만 옮겼다
 */
const PARTS = {
  fact: [
    { key: "nag_open", title: "첫 잔소리", stage: "intro" },
    { key: "nag_room", title: "이 방 전체에 하는 잔소리", stage: "intro" },
    { key: "nag_cards", title: "사람별 잔소리 카드", stage: "people" },
    { key: "nag_others", title: "그 밖의 멤버 한 줄 잔소리", stage: "others" },
    { key: "nag_last", title: "마지막 한마디", stage: "outro" },
  ],
  // v3.4 쌍욕하는 감독: 잔소리보다 세게, 봐주는 말 없이 팩트(인용·숫자)로 쌍욕하며 깬다. 키는 래퍼 때 이름 그대로(저장된 리포트 호환)
  roast: [
    { key: "roast_intro", title: "라커룸 소집", stage: "intro" },
    { key: "roast_room", title: "전원 집합", stage: "intro" },
    { key: "roast_verses", title: "선수별 혹평", stage: "people" },
    { key: "roast_others", title: "벤치 멤버 한 소리씩", stage: "others" },
    { key: "roast_outro", title: "최종 명단 발표", stage: "outro" },
  ],
  // v3.7 팩폭하는 친구(매운맛): 잔소리하는 친구가 봐주지 않고 팩트로 때린다. 보통맛(fact)과 쌍욕(roast) 사이
  spicy: [
    { key: "spicy_open", title: "첫 팩폭", stage: "intro" },
    { key: "spicy_room", title: "이 방 전체 팩폭", stage: "intro" },
    { key: "spicy_cards", title: "사람별 팩폭 카드", stage: "people" },
    { key: "spicy_others", title: "그 밖의 멤버 한 줄 팩폭", stage: "others" },
    { key: "spicy_last", title: "마지막 팩폭", stage: "outro" },
  ],
  // v3.10 팬클럽 회장(애정): 이 방의 1호 팬이 멤버를 최애처럼 덕질한다. 놀림·조언 없이 사랑스러운 순간만
  love: [
    { key: "love_open", title: "팬카페 개설 공지", stage: "intro" },
    { key: "love_room", title: "이 방 입덕 포인트", stage: "intro" },
    { key: "love_cards", title: "멤버별 최애 카드", stage: "people" },
    { key: "love_others", title: "그 밖의 멤버 한 줄 영업", stage: "others" },
    { key: "love_letter", title: "팬레터", stage: "outro" },
  ],
  // v3.13 주책맞은 옆집 아줌마(주책): 이 방을 엿본 동네 아줌마가 감탄사·과장·오지랖으로 소문을 낸다
  nosy: [
    { key: "nosy_open", title: "동네에 퍼진 소문", stage: "intro" },
    { key: "nosy_room", title: "이 방 사람들 사는 얘기", stage: "intro" },
    { key: "nosy_cards", title: "사람별 소문", stage: "people" },
    { key: "nosy_others", title: "그 밖의 사람들 한 줄 소문", stage: "others" },
    { key: "nosy_last", title: "아줌마의 마지막 오지랖", stage: "outro" },
  ],
  // 담임 선생님: 예전 warm 행과 평가 기록이 이어지게 키(care_*)는 그대로 둔다
  warm: [
    { key: "care_open", title: "학급 개요", stage: "intro" },
    { key: "care_habits", title: "이 반의 좋은 습관", stage: "intro" },
    { key: "care_people", title: "학생별 종합 의견", stage: "people" },
    { key: "care_others", title: "그 밖의 학생들", stage: "others" },
    { key: "care_advice", title: "서로에게 건네는 조언", stage: "outro" },
    { key: "care_letter", title: "담임의 편지", stage: "outro" },
  ],
  show: [
    { key: "show_open", title: "오프닝", stage: "intro" },
    { key: "show_vcr", title: "하이라이트 VCR", stage: "intro" },
    { key: "show_cast", title: "출연자 소개", stage: "people" },
    { key: "show_others", title: "그 밖의 출연자", stage: "others" },
    { key: "show_corner", title: "이 방 시상식", stage: "outro" },
    { key: "show_close", title: "클로징", stage: "outro" },
  ],
  docu: [
    { key: "docu_habitat", title: "서식지", stage: "intro" },
    { key: "docu_seasons", title: "계절의 변화", stage: "intro" },
    { key: "docu_life", title: "개체별 관찰", stage: "people" },
    { key: "docu_others", title: "그 밖의 개체들", stage: "others" },
    { key: "docu_moment", title: "결정적 장면", stage: "outro" },
    { key: "docu_outro", title: "내레이션 마무리", stage: "outro" },
  ],
  detective: [
    { key: "case_brief", title: "사건 개요", stage: "intro" },
    { key: "case_timeline", title: "사건 재구성", stage: "intro" },
    { key: "case_people", title: "관련자 프로필", stage: "people" },
    { key: "case_others", title: "그 밖의 관련자", stage: "others" },
    { key: "case_open", title: "미해결 의문", stage: "outro" },
    { key: "case_verdict", title: "수사 결론", stage: "outro" },
  ],
  // 예전 행 전용(v2.3부터 고를 수 없다). 저장된 record 리포트의 구성 키를 그대로 읽는다
  record: [
    { key: "rec_class", title: "학급 개요", stage: "intro" },
    { key: "rec_students", title: "학생별 행동 특성 및 종합 의견", stage: "people" },
    { key: "rec_attendance", title: "출결·참여 특기사항", stage: "outro" },
    { key: "rec_overall", title: "담임 총평", stage: "outro" },
  ],
} as const satisfies Record<Tone, readonly { key: string; title: string; stage: Stage }[]>;

/** 리포트 구성 키. 섹션의 part가 이 값이다 */
export type PartKey = (typeof PARTS)[Tone][number]["key"];
/** 그 말투의 구성 키 */
export type PartOf<T extends Tone> = (typeof PARTS)[T][number]["key"];
export type Part = { key: PartKey; title: string; stage: Stage };

export const TONES: Record<Tone, { label: string; parts: readonly Part[] }> = {
  fact: { label: "잔소리하는 친구", parts: PARTS.fact },
  roast: { label: "쌍욕하는 감독", parts: PARTS.roast },
  spicy: { label: "팩폭하는 친구", parts: PARTS.spicy },
  love: { label: "팬클럽 회장", parts: PARTS.love },
  nosy: { label: "주책맞은 옆집 아줌마", parts: PARTS.nosy },
  warm: { label: "담임 선생님", parts: PARTS.warm },
  show: { label: "예능 MC 중계", parts: PARTS.show },
  docu: { label: "자연 다큐 내레이터", parts: PARTS.docu },
  detective: { label: "탐정 사건 보고서", parts: PARTS.detective },
  // 예전 record 리포트도 합친 말투 이름으로 보인다
  record: { label: "담임 선생님", parts: PARTS.record },
};

/** 표지·공유·OG·내 연재의 인물 이름(v3.12: 애정은 개인톡이면 연애 상담사) */
export const toneLabelFor = (tone: Tone, concept: Concept): string => (tone === "love" && concept === "couple" ? LOVE_COUPLE_LABEL : TONES[tone].label);

/**
 * 사람을 다루는 구성 키(개인별 자리: people·others). 리포트 화면이 저장된 섹션을 종합·멤버별·마무리로 나눌 때 쓴다.
 * v2.3까지만 쓰던 키(case_exhibits 등)는 사람 구성이 아니라 여기 없다
 */
export const PEOPLE_PART_KEYS: ReadonlySet<string> = new Set(
  Object.values(PARTS).flatMap((parts) => parts.filter((p) => p.stage === "people" || p.stage === "others").map((p) => p.key)),
);
