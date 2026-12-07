// '누가 한 말일까?' 퀴즈(v3.17, 2026-12-07 사용자: "퀴즈부터" → "알아서 만들어 줘"). 공유 링크·데모의 /quiz 화면이 쓴다.
// v3.18(2026-12-07 사용자: "기존 퀴즈에 섞기"): 인용 문제 사이에 방 기록 문제(칭호·대화 버릇 1위·단짝·대화 지분 1위)를 섞는다.
// 문제는 리포트에 이미 있는 인용(사람 섹션의 명대사·문단 근거)과 공유 화면에 이미 보이는 통계 카드(칭호 '누가 더 ___?'·부록)에서만 코드가 고른다:
// AI 호출·DB·새 데이터가 없고, 공유 화면에 이미 보이는 것만 쓰니 새로 드러나는 것이 없다. 보낸 사람은 검증 때 페이로드에서 찾아 저장한 값(StoredQuote.sender)이다.
// 같은 리포트면 누가 열어도 같은 문제·같은 보기 순서다(친구끼리 점수를 견줄 수 있게): 무작위는 문제 번호로 씨앗을 만든 고정 난수다.
// 인용 문제 규칙
//   - 쓸 수 있는 말: 통계(byPerson)에 있는 사람이 보낸 것, ㅋ·ㅎ·자모·공백·문장부호를 빼고 minChars자 이상, maxChars자 이하,
//     정답인 사람의 이름(두 글자 이상)이 들어 있지 않은 것. 두 사람 이상이 똑같이 한 말(공백·문장부호 무시)은 누가 했는지 모호해 뺀다
//   - 같은 메시지(msg_id)는 한 번만. 명대사를 근거보다 먼저 쓴다(그 사람다운 말이라서)
//   - 사람마다 고르게(돌아가며 하나씩) 남은 자리만큼 뽑는다
// 기록 문제 규칙(최대 maxStatQuestions개, 나머지 자리는 인용)
//   - 칭호(lib/stats/titles, 베프 페어는 짝이라 뺀다): 정답 = 화면 칭호 카드의 주인
//   - 대화 버릇 1위(lib/stats/details habitTable): 화면 표에 보이는 %가 1위와 같은 사람이 있으면(동률) 뺀다
//   - 단짝(partnerCardRows): "A에게 가장 많이 답해 주는 사람". 세 사람 이상 방만(A는 보기에서 빠진다), 답한 횟수가 같은 2위가 있으면 뺀다
//   - 대화 지분 1위(shareRows): 메시지 수가 같은 2위가 있으면 뺀다
//   - 출처(칭호 → 버릇 → 단짝 → 지분)를 돌아가며 하나씩, 그 출처 안에서는 아직 기록 문제 정답이 아닌 사람 것을 먼저 고른다
// 섞기: 인용(섞음)과 기록(섞음)을 고르게 끼워 넣고(기록이 맨 앞에 오지 않게), 같은 사람이 연달아 정답이 되지 않게 뒤쪽 문제를 당겨 온다
// 보기는 정답 + 오답 최대 maxOptions-1명. 오답은 문제에 나오는 사람과 메시지가 많은 distractorTop명 중에서 고른다(거의 말 안 한 사람은 보기만 봐도 지울 수 있어서)
// 사람이 둘보다 적거나 문제가 minQuestions개보다 적으면 빈 목록(퀴즈 없음)
import { formatCount } from "@/components/stats/format";
import type { StoredQuote, StoredReport } from "@/lib/llm/schema";
import type { ChatStats } from "@/lib/stats/compute";
import { habitTable, partnerCardRows, shareRows } from "@/lib/stats/details";
import { titleCards } from "@/lib/stats/titles";

export const QUIZ_RULES = { maxQuestions: 10, maxStatQuestions: 4, minQuestions: 3, maxOptions: 4, minChars: 5, maxChars: 120, distractorTop: 6 } as const;

interface QuizBase {
  /** 인용 문제는 메시지 번호(m<번호>), 기록 문제는 "title:laugh"처럼 출처:열쇠 */
  id: string;
  /** 정답(사람 표시 이름) */
  answer: string;
  /** 정답을 포함한 보기(섞은 순서) */
  options: string[];
}

/** 인용 문제: 리포트 속 실제 메시지 한 줄을 보고 보낸 사람을 맞힌다 */
export interface QuoteQuestion extends QuizBase {
  kind: "quote";
  /** 검증을 거친 원문 부분(화면은 maskPasswords를 거쳐 그린다) */
  quote: string;
  /** 보낸 시각(ISO +09:00) */
  at: string;
}

/** 기록 문제(v3.18): 공유 화면의 칭호·부록 카드 한 줄을 보고 그 사람을 맞힌다 */
export interface StatQuestion extends QuizBase {
  kind: "stat";
  /** 문제 제목 뒤쪽("이 칭호는 누구 것일까요?") */
  ask: string;
  /** 장식 이모지 */
  emoji: string;
  /** 카드 큰 줄(칭호·버릇 이름) */
  label: string;
  /** 카드 작은 줄(무엇으로 정했는지) */
  hint: string;
  /** 고른 뒤 보이는 값 한 줄(공유 화면 카드와 같은 값) */
  detail: string;
}

export type QuizQuestion = QuoteQuestion | StatQuestion;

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

/** 보기를 붙이기 전의 문제 */
type Draft = Omit<QuoteQuestion, "options"> | (Omit<StatQuestion, "options"> & { exclude?: string });

/**
 * 같은 사람이 연달아 정답이 되지 않게 뒤쪽에서 다른 사람 문제를 당겨 온다. 같은 종류(인용·기록)를 먼저 찾아
 * 끼워 넣은 자리를 지키고, 없으면 종류가 달라도 당긴다(안 되면 그대로)
 */
function spread(items: Draft[]): Draft[] {
  const out = [...items];
  for (let i = 1; i < out.length; i++) {
    const prev = out[i - 1].answer;
    if (out[i].answer !== prev) continue;
    let j = out.findIndex((x, k) => k > i && x.answer !== prev && x.kind === out[i].kind);
    if (j < 0) j = out.findIndex((x, k) => k > i && x.answer !== prev);
    if (j > i) [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 기록 문제를 인용 사이에 고르게 끼운다: k개 기록의 i번째는 전체 n개 중 floor((i+1)·n/(k+1))번 자리(맨 앞은 인용) */
function interleave(quotes: Draft[], stats: Draft[]): Draft[] {
  const n = quotes.length + stats.length;
  const at = new Set(stats.map((_, i) => Math.floor(((i + 1) * n) / (stats.length + 1))));
  const out: Draft[] = [];
  let qi = 0;
  let si = 0;
  for (let i = 0; i < n; i++) out.push(at.has(i) && si < stats.length ? stats[si++] : qi < quotes.length ? quotes[qi++] : stats[si++]);
  return out;
}

/** 메시지 많은 순(같으면 이름 순) */
const byCount = (byPerson: Record<string, number>) => (a: string, b: string) => (byPerson[b] ?? 0) - (byPerson[a] ?? 0) || (a < b ? -1 : a > b ? 1 : 0);

/** 쓸 수 있는 인용(명대사 먼저, 같은 메시지 한 번) */
function usableQuotes(report: Pick<StoredReport, "sections">, members: ReadonlySet<string>): { q: StoredQuote; persona: boolean }[] {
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
  return candidates.filter(({ q }) => {
    if (!members.has(q.sender)) return false;
    const key = core(q.quote);
    const length = Array.from(key).length;
    if (length < QUIZ_RULES.minChars || Array.from(q.quote).length > QUIZ_RULES.maxChars) return false;
    if (Array.from(q.sender.trim()).length >= 2 && q.quote.includes(q.sender.trim())) return false;
    return (saidBy.get(key)?.size ?? 0) === 1;
  });
}

type StatDraft = Omit<StatQuestion, "options"> & { exclude?: string };

/** 기록 문제 후보를 출처별로(칭호 → 버릇 → 단짝 → 지분). 공유 화면 카드와 같은 함수로 만든다. members는 메시지가 있는 사람 */
export function statSources(stats: ChatStats, members: ReadonlySet<string> = new Set(Object.keys(stats.byPerson).filter((n) => (stats.byPerson[n] ?? 0) > 0))): StatDraft[][] {
  const titles: StatDraft[] = titleCards(stats)
    .filter((c) => c.key !== "bff" && members.has(c.winner))
    .map((c) => ({ kind: "stat", id: `title:${c.key}`, answer: c.winner, ask: "이 칭호는 누구 것일까요?", emoji: c.emoji, label: c.title, hint: c.desc, detail: c.value }));

  const table = habitTable(stats);
  const habits: StatDraft[] = table.columns.flatMap((col, i): StatDraft[] => {
    const top = table.rows[table.tops[i]];
    if (!top || !members.has(top.name)) return [];
    // 화면 표에 보이는 %가 1위와 같은 사람이 있으면 정답이 모호하다
    if (table.rows.some((row) => row !== top && row.values[i] === top.values[i])) return [];
    const emoticon = col.key === "emoticon";
    return [
      {
        kind: "stat",
        id: `habit:${col.key}`,
        answer: top.name,
        ask: "이 버릇 1위는 누구일까요?",
        emoji: "✍️",
        label: `${col.name}(${col.symbol})`,
        hint: emoticon ? "전체 메시지 가운데 이모티콘 비율 1위" : "글 메시지 가운데 이 버릇이 든 비율 1위",
        detail: `${top.name} · ${emoticon ? "메시지" : "글"}의 ${top.values[i]}%`,
      },
    ];
  });

  // 단짝: 세 사람 이상(A를 빼고도 보기가 둘 이상), 답한 횟수가 같은 2위가 없을 때만
  const partners: StatDraft[] =
    members.size < 3
      ? []
      : partnerCardRows(stats).flatMap((r, i): StatDraft[] => {
          if (!members.has(r.name) || !members.has(r.partner)) return [];
          const counts = Object.values(stats.replyPairs?.[r.name] ?? {}).sort((a, b) => b - a);
          if (counts.length > 1 && counts[1] === counts[0]) return [];
          return [
            {
              kind: "stat",
              id: `partner:${i}`,
              answer: r.partner,
              exclude: r.name,
              ask: "누가 가장 많이 답해 줄까요?",
              emoji: "🤝",
              label: `${r.name}에게 가장 많이 답해 주는 사람`,
              hint: "10분 안에 답한 횟수가 가장 많다",
              detail: `${r.partner} · ${formatCount(r.n)}번`,
            },
          ];
        });

  const rows = shareRows(stats);
  const share: StatDraft[] =
    rows.length >= 2 && rows[0].count !== rows[1].count && members.has(rows[0].name)
      ? [
          {
            kind: "stat",
            id: "share",
            answer: rows[0].name,
            ask: "누가 가장 많이 말했을까요?",
            emoji: "💬",
            label: "대화 지분 1위",
            hint: "이 방 메시지를 가장 많이 보냈다",
            detail: `${rows[0].name} · ${rows[0].share} · ${formatCount(rows[0].count)}개`,
          },
        ]
      : [];

  return [titles, habits, partners, share];
}

export function buildQuiz(report: Pick<StoredReport, "sections">, stats: ChatStats): QuizQuestion[] {
  const byPerson = stats.byPerson;
  const people = Object.keys(byPerson).filter((name) => (byPerson[name] ?? 0) > 0).sort(byCount(byPerson));
  if (people.length < 2) return [];
  const members = new Set(people);

  const usable = usableQuotes(report, members);
  const sources = statSources(stats, members);
  const seed = [...usable.map(({ q }) => q.msg_id), ...sources.flat().map((s) => s.id)].join(",");
  const rand = rngOf(seedOf(seed));

  // 기록 문제: 출처를 돌아가며 하나씩, 출처 안에서는 아직 정답이 아닌 사람 것을 먼저
  const queues = sources.map((list) => shuffled(list, rand));
  const statPicked: StatDraft[] = [];
  while (statPicked.length < QUIZ_RULES.maxStatQuestions && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      if (statPicked.length >= QUIZ_RULES.maxStatQuestions || queue.length === 0) continue;
      const used = new Set(statPicked.map((s) => s.answer));
      const at = Math.max(0, queue.findIndex((s) => !used.has(s.answer)));
      statPicked.push(...queue.splice(at, 1));
    }
  }

  // 인용 문제: 사람마다 명대사(섞음) → 근거(섞음) 줄을 세우고 돌아가며 하나씩, 남은 자리만큼
  const room = QUIZ_RULES.maxQuestions - statPicked.length;
  const lines = people
    .map((name) => {
      const mine = usable.filter(({ q }) => q.sender === name);
      return [...shuffled(mine.filter((c) => c.persona), rand), ...shuffled(mine.filter((c) => !c.persona), rand)].map((c) => c.q);
    })
    .filter((line) => line.length > 0);
  const quotePicked: StoredQuote[] = [];
  for (let round = 0; quotePicked.length < room && lines.some((line) => line.length > round); round++) {
    for (const line of lines) {
      if (quotePicked.length >= room) break;
      if (line.length > round) quotePicked.push(line[round]);
    }
  }
  if (quotePicked.length + statPicked.length < QUIZ_RULES.minQuestions) return [];

  const quoteDrafts: Draft[] = shuffled(quotePicked, rand).map((q) => ({ kind: "quote", id: q.msg_id, quote: q.quote, at: q.at, answer: q.sender }));
  const ordered = spread(interleave(quoteDrafts, shuffled(statPicked, rand)));

  // 오답 후보: 문제에 나오는 사람 + 메시지가 많은 사람
  const pool = [...new Set([...ordered.map((d) => d.answer), ...people.slice(0, QUIZ_RULES.distractorTop)])];
  return ordered.map((d): QuizQuestion => {
    const exclude = d.kind === "stat" ? d.exclude : undefined;
    const wrong = shuffled(
      pool.filter((name) => name !== d.answer && name !== exclude),
      rand,
    ).slice(0, QUIZ_RULES.maxOptions - 1);
    const options = shuffled([d.answer, ...wrong], rand);
    if (d.kind === "quote") return { kind: "quote", id: d.id, quote: d.quote, at: d.at, answer: d.answer, options };
    return { kind: "stat", id: d.id, answer: d.answer, ask: d.ask, emoji: d.emoji, label: d.label, hint: d.hint, detail: d.detail, options };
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
export const QUIZ_OG_DESCRIPTION = "리포트에 나온 말과 기록, 누구인지 맞혀 보세요";
