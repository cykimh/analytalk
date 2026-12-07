// '누가 한 말일까?' 퀴즈(v3.17, 2026-12-07 사용자: "퀴즈부터" → "알아서 만들어 줘"). 공유 링크·데모의 /quiz 화면이 쓴다.
// 문제는 리포트에 이미 있는 인용(사람 섹션의 명대사·문단 근거)에서만 코드가 고른다: AI 호출·DB·새 데이터가 없고,
// 공유 화면에 이미 보이는 글만 쓰니 새로 드러나는 것이 없다. 보낸 사람은 검증 때 페이로드에서 찾아 저장한 값(StoredQuote.sender)이다.
// 같은 리포트면 누가 열어도 같은 문제·같은 보기 순서다(친구끼리 점수를 견줄 수 있게): 무작위는 인용 번호로 씨앗을 만든 고정 난수다.
// 규칙
//   - 쓸 수 있는 말: 통계(byPerson)에 있는 사람이 보낸 것, ㅋ·ㅎ·자모·공백·문장부호를 빼고 minChars자 이상, maxChars자 이하,
//     정답인 사람의 이름(두 글자 이상)이 들어 있지 않은 것. 두 사람 이상이 똑같이 한 말(공백·문장부호 무시)은 누가 했는지 모호해 뺀다
//   - 같은 메시지(msg_id)는 한 번만. 명대사를 근거보다 먼저 쓴다(그 사람다운 말이라서)
//   - 사람마다 고르게(돌아가며 하나씩) maxQuestions개까지 뽑고, 순서를 섞어 같은 사람이 연달아 정답이 되지 않게 한다
//   - 보기는 정답 + 오답 최대 maxOptions-1명. 오답은 문제에 나오는 사람과 메시지가 많은 distractorTop명 중에서 고른다
//     (거의 말 안 한 사람은 보기만 봐도 지울 수 있어서)
//   - 쓸 만한 말이 minQuestions개보다 적거나 사람이 둘보다 적으면 빈 목록(퀴즈 없음)
import type { StoredQuote, StoredReport } from "@/lib/llm/schema";

export const QUIZ_RULES = { maxQuestions: 10, minQuestions: 3, maxOptions: 4, minChars: 5, maxChars: 120, distractorTop: 6 } as const;

export interface QuizQuestion {
  /** 인용한 메시지 번호(m<번호>) */
  id: string;
  /** 검증을 거친 원문 부분(화면은 maskPasswords를 거쳐 그린다) */
  quote: string;
  /** 보낸 시각(ISO +09:00) */
  at: string;
  /** 보낸 사람 표시 이름 */
  answer: string;
  /** 정답을 포함한 보기(섞은 순서) */
  options: string[];
}

/** ㅋ·ㅎ·자모만 된 웃음·울음, 공백, 문장부호는 글자 수에 넣지 않는다 */
const NOISE = /[\sㄱ-ㅣ\p{P}\p{S}]/gu;
const core = (text: string) => text.replace(NOISE, "");

/** 문자열 → 32비트 씨앗(FNV-1a) */
function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 고정 난수(mulberry32): 0 이상 1 미만 */
function rngOf(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 같은 사람이 연달아 정답이 되지 않게 뒤쪽에서 다른 사람 문제를 당겨 온다(안 되면 그대로) */
function spread(items: StoredQuote[]): StoredQuote[] {
  const out = [...items];
  for (let i = 1; i < out.length; i++) {
    if (out[i].sender !== out[i - 1].sender) continue;
    const j = out.findIndex((x, k) => k > i && x.sender !== out[i - 1].sender);
    if (j > i) [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 메시지 많은 순(같으면 이름 순) */
const byCount = (byPerson: Record<string, number>) => (a: string, b: string) => (byPerson[b] ?? 0) - (byPerson[a] ?? 0) || (a < b ? -1 : a > b ? 1 : 0);

export function buildQuiz(report: Pick<StoredReport, "sections">, byPerson: Record<string, number>): QuizQuestion[] {
  const people = Object.keys(byPerson).filter((name) => (byPerson[name] ?? 0) > 0).sort(byCount(byPerson));
  if (people.length < 2) return [];
  const members = new Set(people);

  // 후보: 모든 명대사(섹션 순서) → 모든 근거. 같은 메시지는 처음 것만(명대사와 근거가 같은 메시지면 명대사 쪽 글을 쓴다)
  const seen = new Set<string>();
  const candidates: { q: StoredQuote; persona: boolean }[] = [];
  const all = [
    ...report.sections.flatMap((s) => (s.persona?.quotes ?? []).map((q) => ({ q, persona: true }))),
    ...report.sections.flatMap((s) => s.evidence.map((q) => ({ q, persona: false }))),
  ];
  for (const c of all) {
    if (seen.has(c.q.msg_id)) continue;
    seen.add(c.q.msg_id);
    candidates.push({ q: { msg_id: c.q.msg_id, quote: c.q.quote, sender: c.q.sender, at: c.q.at }, persona: c.persona });
  }

  // 두 사람 이상이 똑같이 한 말은 모호하다
  const saidBy = new Map<string, Set<string>>();
  for (const { q } of candidates) {
    const key = core(q.quote);
    saidBy.set(key, (saidBy.get(key) ?? new Set()).add(q.sender));
  }
  const usable = candidates.filter(({ q }) => {
    if (!members.has(q.sender)) return false;
    const key = core(q.quote);
    const length = Array.from(key).length;
    if (length < QUIZ_RULES.minChars || Array.from(q.quote).length > QUIZ_RULES.maxChars) return false;
    if (Array.from(q.sender.trim()).length >= 2 && q.quote.includes(q.sender.trim())) return false;
    return (saidBy.get(key)?.size ?? 0) === 1;
  });
  if (usable.length < QUIZ_RULES.minQuestions) return [];

  const rand = rngOf(seedOf(usable.map(({ q }) => q.msg_id).join(",")));

  // 사람마다 명대사(섞음) → 근거(섞음) 줄을 세우고 돌아가며 하나씩
  const queues = people
    .map((name) => {
      const mine = usable.filter(({ q }) => q.sender === name);
      return [...shuffled(mine.filter((c) => c.persona), rand), ...shuffled(mine.filter((c) => !c.persona), rand)].map((c) => c.q);
    })
    .filter((queue) => queue.length > 0);
  const picked: StoredQuote[] = [];
  for (let round = 0; picked.length < QUIZ_RULES.maxQuestions && queues.some((queue) => queue.length > round); round++) {
    for (const queue of queues) {
      if (picked.length >= QUIZ_RULES.maxQuestions) break;
      if (queue.length > round) picked.push(queue[round]);
    }
  }

  // 오답 후보: 문제에 나오는 사람 + 메시지가 많은 사람
  const pool = [...new Set([...picked.map((q) => q.sender), ...people.slice(0, QUIZ_RULES.distractorTop)])];
  return spread(shuffled(picked, rand)).map((q) => {
    const wrong = shuffled(
      pool.filter((name) => name !== q.sender),
      rand,
    ).slice(0, QUIZ_RULES.maxOptions - 1);
    return { id: q.msg_id, quote: q.quote, at: q.at, answer: q.sender, options: shuffled([q.sender, ...wrong], rand) };
  });
}

export interface QuizVerdict {
  emoji: string;
  title: string;
  line: string;
}

/** 맞힌 비율로 고른 결과 칭호(코드가 고른 고정 문구). 높은 구간부터 본다 */
const VERDICTS: readonly (QuizVerdict & { atLeast: number })[] = [
  { atLeast: 1, emoji: "🎥", title: "이 방 CCTV", line: "한 문제도 안 틀렸어요. 다 보고 있었네요." },
  { atLeast: 0.8, emoji: "💯", title: "찐친 인증", line: "이 방 대화, 꼬박꼬박 읽고 있었네요." },
  { atLeast: 0.5, emoji: "🙂", title: "성실한 단톡러", line: "절반 넘게 알아봤어요." },
  { atLeast: 0.2, emoji: "📵", title: "알림 꺼 둔 사람", line: "가끔은 위로 올려 읽어 보세요." },
  { atLeast: 0, emoji: "👻", title: "이 방 처음 와 봤죠?", line: "리포트로 예습하고 다시 풀어 보세요." },
];

export function quizVerdict(score: number, total: number): QuizVerdict {
  const ratio = total > 0 ? score / total : 0;
  const { emoji, title, line } = VERDICTS.find((v) => ratio >= v.atLeast) ?? VERDICTS[VERDICTS.length - 1];
  return { emoji, title, line };
}

/** 퀴즈 링크 미리보기(OG) 설명. 이름·인용은 넣지 않는다 */
export const QUIZ_OG_DESCRIPTION = "리포트에 나온 실제 메시지, 누가 보냈는지 맞혀 보세요";
