// PRD 확정 수치. 값을 바꾸면 PRD도 함께 고친다.

// 편 생성 (서버)
export const EPISODE_DEADLINE_MS = 270_000; // 편당 마감 (maxDuration = 300)
/**
 * 페이로드 JSON 상한 4MB. Vercel 함수의 요청 본문 한도 4.5MB(4,500,000바이트로 어림) 안에 들어가는지 셈:
 * - 요청 본문은 페이로드 JSON(POST /api/conversations) 또는 { id, payload }(다시 쓰기, id 64자 이하)라 페이로드 밖 몫은 100바이트 안팎이다
 * - Sonnet 입력 예산 900,000토큰(v3.6: 700,000 → 900,000) × TOKENS_PER_CHAR 1.0 → 대화 본문은 90만 자 이하(프롬프트·통계·범례 몫을 빼면 더 적다).
 *   한글은 UTF-8로 글자당 3바이트(서로게이트 쌍 이모지는 UTF-16 2자에 4바이트)라 본문은 2.7MB 이하
 * - 전체 stats JSON(날짜별 수·달별·사람별 표)은 몇 년 치 단톡방도 수백 KB라, 페이로드는 보통 2.5MB 안쪽이다
 * - buildPayloadForBudget은 본문 글자 수를 (4MB × 0.9 − stats 바이트) ÷ 3으로도 묶어, 예산을 더 올려도 페이로드가 약 3.6MB를 넘지 않는다
 * 그래서 4MB를 그대로 두고 4.5MB까지 약 0.5MB(JSON 이스케이프·요청의 다른 필드) 여유를 둔다. 4.5MB에 가깝게 올리지 않는다
 */
export const MAX_PAYLOAD_BYTES = 4_000_000;
export const TOKENS_PER_CHAR = 1.0;
/**
 * 모델별 입력 예산(토큰). 표 밖의 모델은 FALLBACK. 서버의 INPUT_TOKEN_BUDGET env가 이 값을 덮어쓴다.
 * v3.6(2026-12-01 사용자 "입력예산을 더 늘리거나 최적화"): Sonnet 5.5 700,000 → 900,000. 컨텍스트 1M에서 서버 countTokens 허용치(× 1.05 = 945,000)와
 * 응답 몫(REPORT_MAX_TOKENS 32,000)을 더해도 977,000이라 넘지 않는다. 실측(121,463건 단톡방)은 보낸 메시지 24% → 약 31%, 리포트 원가 약 $2.2 → $2.8
 */
export const INPUT_TOKEN_BUDGET_BY_MODEL: readonly (readonly [string, number])[] = [
  ["claude-sonnet-5-6", 900_000], // v4.5부터 기본 모델. 컨텍스트 1M·단가·토크나이저가 5.5와 같다
  ["claude-sonnet-5-5", 900_000],
  ["claude-opus-5-5", 128_000],
];
export const FALLBACK_INPUT_TOKEN_BUDGET = 128_000;
/** 날짜가 붙은 스냅샷 id도 같은 모델로 본다(lib/llm/cost.ts priceOf와 같은 규칙) */
export function inputTokenBudgetFor(model: string): number {
  const hit = INPUT_TOKEN_BUDGET_BY_MODEL.find(([id]) => model === id || model.startsWith(`${id}-`));
  return hit ? hit[1] : FALLBACK_INPUT_TOKEN_BUDGET;
}
export const PROMPT_RESERVE_TOKENS = 13_000; // system 프롬프트·리포트 지시 몫(토큰 어림, v2.2 말투별 구성으로 6000 → 7000, v2.3 문단 길이 예시로 7000 → 8000, v2.4 판정 지시·세 부분 구성으로 8000 → 9000, v2.7 묶음 줄·접은 표시 데이터 계약으로 9000 → 9500, v2.8·v2.9 케미 온도·페르소나·관계 카드 출력 설명으로 9500 → 10500, v3.3 반복 줄이기·말버릇 몫·별명 칩·호칭 지도 설명과 그 밖의 멤버 12명 기호 목록으로 10500 → 12000, v3.7.1 공통 줄(판정만 틀려도 됨·예시는 모양만)·명대사 기준으로 12000 → 12500, report-29 반복 줄이기의 최상급·'먼저' 한도로 12500 → 13000. 가장 긴 것(감독 개인별 호출)은 약 12,650자). <stats>(호칭 지도 포함)는 promptStatsTokens가 따로 센다. 정확한 값은 countTokens로 확인한다

// 모델에게 보여 주는 통계 요약(statsForPrompt). 서버의 자리표시자 해석은 전체 stats를 쓴다
export const PROMPT_STATS_MAX_PEOPLE = 12;
/** v3.3: 24 → 60. 분석 기간이 최근 60개월(MAX_ANALYSIS_MONTHS)까지라 모델이 기간 전체의 달별 통계를 본다(크기는 buildPayloadForBudget이 transcript 몫에서 뺀다) */
export const PROMPT_STATS_MAX_MONTHS = 60;
export const PROMPT_STATS_MAX_CROSSED = 20;

// 분석 기간(v3.3 R2, 2026-11-30 사용자 최종): 고르지 않는다. 대화가 이보다 길면 마지막 메시지 기준 최근 이만큼만(통계·AI 입력 모두), 아니면 전체
export const MAX_ANALYSIS_MONTHS = 60;

// 보관·한도·예산
export const RETENTION_DAYS = 30;
export const DEFAULT_MONTHLY_LIMIT = 3; // 초대 코드 기본 월 한도(건). v3.4: 2 → 3 (2026-12-01 사용자 "초대코드로는 3번까지")
export const WEEKLY_CAP_USD = 22.5; // 전역 주간 차단
export const MONTHLY_BUDGET_USD = 90;
/**
 * 건당 추정 원가(대화 한 건 = 리포트 한 번). 실측 3건이 쌓이기 전까지는 $2.2로 둔다(v2.6~v3.2 값 그대로).
 * v3.3 다시 셈(lib/llm/cost.ts의 Sonnet 5.5 단가: 입력 $2, 캐시 쓰기 $2.5, 캐시 읽기 $0.10, 출력 $10 /MTok)은 약 $1.9~2.1이지만
 * 호출이 4개에서 최대 6개로 늘었고 뒤 호출이 모두 캐시를 읽는다는 가정이라(못 읽으면 호출마다 약 $1.0~1.3이 더 든다: jobs의 cache_miss 경고)
 * 주간 한도 판정이 낮게 잡히지 않도록 올림한 값을 유지한다. 실측이 쌓이면 DB의 avg_conversation_cost가 실측 평균을 쓴다
 */
export const DEFAULT_EST_COST_USD = 2.2;
export const MAX_REPORT_RUNS = 3; // 리포트의 유료 실행 상한(처음 1번 + [다시 쓰기] 2번). 넘으면 retry가 429 retry_limit
/** v4.3 AI 없이 연말결산만 만들기: 원가가 없어 월 한도에 세지 않는 대신, 저장 공간을 지키려고 초대 코드마다 하루 개수와 통계 크기만 막는다 */
export const MAX_RECAPS_PER_DAY = 20;
export const MAX_RECAP_BYTES = 1_000_000;
/** conversations.prompt_version에 넣는 값. 리포트 행(episodes)이 없는 대화 중 이 값인 것만 '결산만'으로 읽는다(lib/server/repo) */
export const RECAP_ONLY_VERSION = "recap-1";
/** 결산만 만든 대화의 리포트 상태. DB의 상태값이 아니라 리포트 행이 없다는 뜻이다 */
export const NO_REPORT = "none";
export const CYCLE_ANCHOR_DAY = 1; // 크레딧 주기 기준일(서울 00:00 시작). settings.cycle_anchor_day 기본값과 같다

// 관리자 화면(/admin, v3.5). 관리자는 초대 코드의 속성(invites.admin)이다
export const ADMIN_LABEL_MAX = 40; // 초대 코드 별칭(운영자만 알아보는 이름) 글자 수 상한
export const ADMIN_MONTHLY_LIMIT_MAX = 1000; // 화면에서 만드는 코드의 월 한도 상한(건)
export const ADMIN_USD_MAX = 1000; // 주간 상한·월 예산 입력 상한(USD)
/** [지금 멈추기]가 거는 정지 시각. 이보다 늦은 정지는 '다시 열 때까지'로 보인다(자동 정지는 길어야 다음 주기 시작) */
export const MANUAL_PAUSE_UNTIL = "9999-12-31T00:00:00.000Z";

// 검증
export const MAX_QUOTES_PER_REPORT = 30; // 리포트 전체 근거 인용 상한(v2.2: 섹션 최대 10개 × 섹션당 최대 3개라 16 → 30. 분량 단계별 목표는 lib/llm/prompt.ts VOLUMES)
export const PARTIAL_DROP_RATIO = 0.3; // 문단 30% 이상 삭제되면 partial
export const RECOGNITION_WARN = 0.98; // 줄 인식률 경고 기준
export const NOTE_MAX_CHARS = 60;
export const MAX_READING_NOTES = 20; // 저장·표시하는 reading_notes 개수 상한

// 보낼 메시지 고르기(대화 전체가 buildPayload tokenBudget에 안 들어갈 때). 몫은 tokenBudget에 대한 비율이다
export const SAMPLE_TAIL_SHARE = 0.2; // 마지막 메시지까지 이어지는 최근 구간. 다 고르고 남은 몫도 여기에 더한다
export const SAMPLE_BUSY_SHARE = 0.1; // 가장 활발했던 날들(그날 첫 메시지부터). 다 담고 남으면 달 몫으로 간다
export const SAMPLE_BUSY_DAYS = 3;
export const SAMPLE_CHUNKS_PER_MONTH = 3; // 달 몫을 나눌 연속 덩어리 수 상한(달 안에서 고르게 띄운다)
export const SAMPLE_MIN_CHUNK_CHARS = 1500; // 덩어리 하나의 최소 몫(글자). 달 몫이 작으면 덩어리 수를 줄인다
// v3.3: 같은 예산을 더 알차게(대화 전체가 안 들어가 고를 때만)
export const TEXT_MAX_CHARS = 300; // 한 메시지 본문 상한. 넘으면 앞 300자 + "…"(붙여 넣은 기사·공지가 예산을 먹는다)
export const MEMBER_FLOOR = 120; // 멤버마다 transcript에 넣을 글 줄 수의 최소(그 사람 글 줄이 이보다 적으면 있는 만큼)
export const SAMPLE_FLOOR_SHARE = 0.12; // 멤버 최소 몫을 미리 떼어 두는 몫(tokenBudget의 비율 상한). 안 쓴 몫은 최근 구간이 가져간다
export const SAMPLE_RECENT_WEIGHT = 2; // 달 몫의 가중치: 가장 오래된 달 1 → 가장 최근 달 이 값(선형)

// 통계
export const SILENCE_GAP_MS = 21_600_000; // 6시간
export const NIGHT_START = 22;
export const NIGHT_END = 5;
/** v2.9 글 모양: 이 글자 수 이상이면 장문, 이하면 단문 */
export const LONG_MESSAGE_CHARS = 50;
export const SHORT_MESSAGE_CHARS = 5;
/** v2.9 자주 쓰는 단어: 사람마다 이만큼 */
export const TOP_WORDS = 10;

// 클라이언트·세션
export const POLL_MS = 3000;
export const NOTES_FLUSH_MS = 5000;
export const SESSION_COOKIE = "analytalk_session";
export const SESSION_TTL_DAYS = 30;
/** 초대 코드 화면의 Turnstile 위젯 action. 서버는 siteverify 응답의 action이 이것과 같아야 통과시킨다 */
export const TURNSTILE_INVITE_ACTION = "invite";

// 모델·테스트
/** v4.5(2026-12-23 사용자 "Sonnet 5.6 새 모델로 먼저 적용해주고"). 되돌리려면 Vercel env ANTHROPIC_MODEL=claude-sonnet-5-5 */
export const DEFAULT_MODEL = "claude-sonnet-5-6";
export const E2E_INVITE_CODE = "E2ETESTCODE";
/** 테스트 모드(E2E)에서만 있는 관리자 코드. 운영 DB에는 없다 */
export const E2E_ADMIN_CODE = "E2EADMINCODE";

/** E2E 테스트 모드. Vercel에서는 절대 켜지지 않는다. */
export const isE2E = () => process.env.ANALYTALK_E2E === "1" && !process.env.VERCEL;
